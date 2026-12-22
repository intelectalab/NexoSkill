<?php

declare(strict_types=1);

namespace App\Modules\Certificates\Application;

use App\Modules\Assessment\Application\Contracts\CourseResults;
use App\Modules\Certificates\Domain\Events\CertificateRevoked;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;
use BaconQrCode\Renderer\Image\SvgImageBackEnd;
use BaconQrCode\Renderer\ImageRenderer;
use BaconQrCode\Renderer\RendererStyle\RendererStyle;
use BaconQrCode\Writer;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Los certificados de quien pregunta, los de un curso y la página que comprueba uno. */
final readonly class Certificates
{
    public function __construct(private TenantContext $context, private Issuer $issuer, private CourseDirectory $courses, private CourseResults $results, private CurrentPerson $person, private StudentDirectory $people) {}

    /** @return array{issued: list<array<string, mixed>>, pending: list<array<string, mixed>>} */
    public function mine(): array
    {
        $me = $this->person->id();
        $issued = DB::table('certificates')->where('student_id', $me)->orderByDesc('issued_at')->get();
        $pending = [];
        foreach ($this->courses->attended($me) as $course => $title) {
            if ($issued->contains('course_id', $course) || ! $this->issuer->settings($course)->is_enabled) {
                continue;
            }
            $pending[] = ['course_id' => $course, 'title' => $title, 'missing' => $this->issuer->missing($course, $me)[$me]['list'] ?? []];
        }

        return ['issued' => array_values($issued->map(fn (stdClass $c): array => [...self::present($c), 'reason' => $c->revoke_reason])->all()), 'pending' => $pending];
    }

    /** @return array<string, mixed> */
    public function ofCourse(string $courseId): array
    {
        $this->courses->authorize($courseId);
        $rows = DB::table('certificates')->where('course_id', $courseId)->orderByDesc('issued_at')->get();
        $missing = $this->issuer->missing($courseId);
        $people = $this->people->describe(array_keys($missing));
        $valid = $rows->whereNull('revoked_at')->pluck('student_id')->flip();
        $waiting = [];
        foreach ($missing as $student => $m) {
            if (! $valid->has($student)) {
                $waiting[] = ['student_id' => $student, 'name' => trim(($people[$student]['first_name'] ?? '').' '.($people[$student]['last_name'] ?? '')), 'missing' => $m['list'], 'revoked' => $rows->contains('student_id', $student)];
            }
        }
        usort($waiting, fn (array $a, array $b): int => mb_strtolower($a['name']) <=> mb_strtolower($b['name']));

        return ['settings' => (array) $this->issuer->settings($courseId), 'pass' => $this->results->passMark($courseId), 'waiting' => $waiting,
            'issued' => array_values($rows->map(fn (stdClass $c): array => [...self::present($c), 'id' => $c->id, 'student_id' => $c->student_id, 'reason' => $c->revoke_reason])->all())];
    }

    /** @param array{is_enabled: bool, needs_pass: bool, hours: int|null, valid_months: int|null, signer_name: string|null, signer_role: string|null} $settings */
    public function configure(string $courseId, array $settings): void
    {
        $this->courses->authorize($courseId);
        DB::table('certificate_settings')->upsert([...$settings, 'tenant_id' => $this->context->tenantId(), 'course_id' => $courseId], ['tenant_id', 'course_id'], array_keys($settings));
        if ($settings['is_enabled']) {
            // Quien ya había terminado lo recibe ahora
            IssueCertificates::dispatch((string) $this->context->tenantId(), $courseId);
        }
    }

    /** @return string el curso al que pertenece */
    public function revoke(string $id, string $reason): string
    {
        $certificate = $this->authorized($id);
        $this->context->elevate(fn () => DB::transaction(function () use ($certificate, $reason): void {
            if (DB::table('certificates')->where('id', $certificate->id)->whereNull('revoked_at')->update(['revoked_at' => now(), 'revoked_by' => $this->person->id(), 'revoke_reason' => $reason]) === 0) {
                return;
            }
            DB::table('audit_events')->insert(['tenant_id' => $this->context->tenantId(), 'actor_user_id' => $this->person->id(), 'action' => 'certificate.revoked', 'subject_type' => 'certificate', 'subject_id' => $certificate->id,
                'changes_json' => json_encode(['reason' => $reason], JSON_THROW_ON_ERROR)]);
            event(new CertificateRevoked($certificate->student_id, $certificate->course_title, $certificate->code, $reason));
        }));

        return $certificate->course_id;
    }

    /** @return string el curso al que pertenece */
    public function reissue(string $id): string
    {
        $certificate = $this->authorized($id);
        if ($certificate->revoked_at === null || ! $this->issuer->again($certificate->course_id, $certificate->student_id)) {
            throw new HttpResponseException(new JsonResponse(['code' => 'NOT_READY', 'message' => 'Todavía no se le puede dar otro: tiene uno vigente o le falta algo del curso.'], 409));
        }

        return $certificate->course_id;
    }

    /**
     * Lo que ve cualquiera con el código, sin cuenta. Ni correo, ni código de alumno, ni por qué se anuló.
     *
     * @return array<string, mixed>
     */
    public function verify(string $code): array
    {
        // Quien pregunta no tiene sesión: lee el servidor, y solo este
        $found = $this->context->elevate(fn (): ?stdClass => DB::table('certificates')->where('code', mb_strtoupper($code))->first()) ?? abort(404);
        $slug = (string) DB::table('tenants')->value('slug');

        return [...self::present($found), 'student' => $found->student_name, 'institution' => $found->institution_name, 'hours' => $found->hours,
            'signer' => $found->signer_name === null ? null : ['name' => $found->signer_name, 'role' => $found->signer_role],
            'qr' => self::qr(str_replace('{slug}', $slug, config()->string('tenancy.institution_url'))."/certificado/{$found->code}")];
    }

    private function authorized(string $id): stdClass
    {
        $certificate = DB::table('certificates')->where('id', $id)->first() ?? abort(404);
        $this->courses->authorize($certificate->course_id);

        return $certificate;
    }

    /** @return array<string, mixed> */
    private static function present(stdClass $c): array
    {
        return ['code' => $c->code, 'student' => $c->student_name, 'title' => $c->course_title, 'grade' => $c->grade, 'issued_at' => $c->issued_at, 'expires_at' => $c->expires_at, 'revoked_at' => $c->revoked_at,
            'state' => match (true) {
                $c->revoked_at !== null => 'REVOKED',
                $c->expires_at !== null && Carbon::parse($c->expires_at)->isPast() => 'EXPIRED',
                default => 'VALID',
            }];
    }

    private static function qr(string $url): string
    {
        $svg = (new Writer(new ImageRenderer(new RendererStyle(240, 0), new SvgImageBackEnd)))->writeString($url);

        return 'data:image/svg+xml;base64,'.base64_encode($svg);
    }
}
