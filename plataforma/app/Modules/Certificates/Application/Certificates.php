<?php

declare(strict_types=1);

namespace App\Modules\Certificates\Application;

use App\Modules\Assessment\Application\Contracts\CourseResults;
use App\Modules\Certificates\Domain\Events\CertificateRevoked;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;
use BaconQrCode\Renderer\Image\SvgImageBackEnd;
use BaconQrCode\Renderer\ImageRenderer;
use BaconQrCode\Renderer\RendererStyle\RendererStyle;
use BaconQrCode\Writer;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;
use stdClass;
use Symfony\Component\HttpFoundation\Response;

/** Los certificados de quien pregunta, los de un curso y la página que comprueba uno. */
final readonly class Certificates
{
    /** Cuántos puede dar un curso. */
    private const int MOST = 6;

    public function __construct(private TenantContext $context, private Issuer $issuer, private CourseDirectory $courses, private CourseResults $results, private CurrentPerson $person, private StudentDirectory $people, private Templates $templates, private Layouts $layouts, private FileCatalog $files) {}

    /** @return array{issued: list<array<string, mixed>>, pending: list<array<string, mixed>>} */
    public function mine(): array
    {
        $me = $this->person->id();
        $issued = DB::table('certificates')->where('student_id', $me)->orderByDesc('issued_at')->get();
        $pending = [];
        foreach ($this->courses->attended($me, 'lessons') as $course => $title) {
            $gives = array_values(array_filter($this->issuer->all($course), fn (stdClass $s): bool => $s->is_enabled));
            foreach ($gives as $s) {
                if ($issued->contains(fn (stdClass $c): bool => $c->course_id === $course && $c->setting_id === $s->id)) {
                    continue;
                }
                $pending[] = ['course_id' => $course, 'setting' => $s->id, 'name' => count($gives) > 1 ? $s->name : null, 'title' => $title, 'missing' => $this->issuer->missing($course, $me, $s)[$me]['list'] ?? []];
            }
        }

        return ['issued' => array_values($issued->map(fn (stdClass $c): array => [...self::present($c), 'course_id' => $c->course_id, 'setting' => $c->setting_id, 'reason' => $c->revoke_reason])->all()), 'pending' => $pending];
    }

    /** @return array<string, mixed> */
    public function ofCourse(string $courseId): array
    {
        $this->courses->authorize($courseId);
        $rows = DB::table('certificates')->where('course_id', $courseId)->orderByDesc('issued_at')->get();
        $gives = $this->issuer->all($courseId);
        $waiting = [];
        foreach ($gives as $s) {
            $missing = $s->is_enabled ? $this->issuer->missing($courseId, null, $s) : [];
            $people ??= $this->people->describe(array_keys($missing));
            $own = $rows->where('setting_id', $s->id);
            $valid = $own->whereNull('revoked_at')->pluck('student_id')->flip();
            foreach ($missing as $student => $m) {
                if ($valid->has($student)) {
                    continue;
                }
                $waiting[] = ['setting' => $s->id, 'student_id' => $student, 'name' => trim(($people[$student]['first_name'] ?? '').' '.($people[$student]['last_name'] ?? '')), 'missing' => $m['list'], 'revoked' => $own->contains('student_id', $student)];
            }
        }
        usort($waiting, fn (array $a, array $b): int => mb_strtolower($a['name']) <=> mb_strtolower($b['name']));

        return ['gives' => array_map(fn (stdClass $s): array => [...array_diff_key((array) $s, ['pass_percent' => 0]), 'pass_grade' => $s->pass_percent === null ? null : $this->results->shown($courseId, (float) $s->pass_percent, typed: true), 'given' => $rows->where('setting_id', $s->id)->count()], $gives), 'title' => $this->courses->titles([$courseId])[$courseId] ?? '', 'templates' => $this->templates->all($courseId), 'pass' => $this->results->passMark($courseId), 'scale' => $this->results->scale($courseId), 'waiting' => $waiting,
            'issued' => array_values($rows->map(fn (stdClass $c): array => [...self::present($c), 'id' => $c->id, 'student_id' => $c->student_id, 'setting' => $c->setting_id, 'reason' => $c->revoke_reason])->all())];
    }

    /**
     * Uno de los certificados del curso. Null: otro más.
     *
     * @param  array{name: string, is_enabled: bool, needs_pass: bool, hours: int|null, valid_months: int|null, signer_name: string|null, signer_role: string|null, template_id: string|null}  $settings
     * @param  string|null  $passGrade  su propia nota mínima, en la escala del curso. Null: la de aprobar
     */
    public function configure(string $courseId, ?string $id, array $settings, ?string $passGrade = null): void
    {
        $this->courses->authorize($courseId);
        if ($settings['template_id'] !== null && ! $this->templates->exists($settings['template_id'], $courseId)) {
            throw ValidationException::withMessages(['template_id' => 'Elige una plantilla.']);
        }
        try {
            $settings['pass_percent'] = $settings['needs_pass'] && $passGrade !== null ? round($this->results->floor($courseId, $passGrade), 2) : null;
        } catch (InvalidArgumentException $e) {
            throw ValidationException::withMessages(['pass_grade' => $e->getMessage()]);
        }
        // Encendido sin decir cuál: el de siempre
        $settings['template_id'] ??= $settings['is_enabled'] ? $this->templates->standard() : null;
        if ($id !== null) {
            abort_if(DB::table('certificate_settings')->where('id', $id)->where('course_id', $courseId)->update($settings) === 0, 404);
        } else {
            $count = DB::table('certificate_settings')->where('course_id', $courseId)->count();
            if ($count >= self::MOST) {
                throw ValidationException::withMessages(['name' => 'Un curso da hasta '.self::MOST.' certificados.']);
            }
            DB::table('certificate_settings')->insert([...$settings, 'tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'position' => $count]);
        }
        if ($settings['is_enabled']) {
            // Quien ya había terminado lo recibe ahora
            IssueCertificates::dispatch((string) $this->context->tenantId(), $courseId);
        }
    }

    /** El primero de los que da el curso. Null: todavía ninguno. */
    public function first(string $courseId): ?string
    {
        $this->courses->authorize($courseId);

        return $this->issuer->all($courseId)[0]->id ?? null;
    }

    /** Solo si nadie lo recibió: los que ya se dieron se quedan con lo que dicen. */
    public function drop(string $courseId, string $id): void
    {
        $this->courses->authorize($courseId);
        if (DB::table('certificates')->where('setting_id', $id)->exists()) {
            throw new HttpResponseException(new JsonResponse(['code' => 'IN_USE', 'message' => 'Ya se entregó. Elige «Este curso no entrega» para que no se dé más.'], 409));
        }
        abort_if(DB::table('certificate_settings')->where('id', $id)->where('course_id', $courseId)->delete() === 0, 404);
    }

    /**
     * Los que dio la institución, del más nuevo al más antiguo.
     *
     * @return array{data: list<array<string, mixed>>, meta: array{total: int, page: int, pages: int}}
     */
    public function issued(string $text): array
    {
        $query = DB::table('certificates');
        foreach (array_slice(array_filter(explode(' ', $text), fn (string $w): bool => $w !== ''), 0, 6) as $word) {
            $like = '%'.addcslashes($word, '%_\\').'%';
            $query->where(fn (Builder $w) => $w->whereLike('student_name', $like)->orWhereLike('course_title', $like)->orWhereLike('code', $like));
        }
        $page = $query->orderByDesc('issued_at')->orderByDesc('id')->paginate(20);

        return ['data' => array_values(array_map(fn (stdClass $c): array => [...self::present($c), 'id' => $c->id, 'reason' => $c->revoke_reason], $page->items())),
            'meta' => ['total' => $page->total(), 'page' => $page->currentPage(), 'pages' => $page->lastPage()]];
    }

    /** @return string el curso al que pertenece */
    public function revoke(string $id, string $reason): string
    {
        $certificate = $this->authorized($id);
        $this->context->elevate(fn () => DB::transaction(function () use ($certificate, $reason): void {
            if (DB::table('certificates')->where('id', $certificate->id)->whereNull('revoked_at')->update(['revoked_at' => now(), 'revoked_by' => $this->person->id(), 'revoke_reason' => $reason]) === 0) {
                return;
            }
            DB::table('audit_events')->insert(['tenant_id' => $this->context->tenantId(), 'actor_user_id' => $this->person->id(), 'action' => 'certificate.revoked', 'ip_address' => request()->ip(), 'subject_type' => 'certificate', 'subject_id' => $certificate->id,
                'changes_json' => json_encode(['reason' => $reason], JSON_THROW_ON_ERROR)]);
            event(new CertificateRevoked($certificate->student_id, $certificate->course_title, $certificate->code, $reason));
        }));

        return $certificate->course_id;
    }

    /** @return string el curso al que pertenece */
    public function reissue(string $id): string
    {
        $certificate = $this->authorized($id);
        if ($certificate->revoked_at === null || ! $this->issuer->again($certificate->course_id, $certificate->student_id, $certificate->setting_id)) {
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

        return [...self::present($found), 'student' => $found->student_name, 'institution' => $found->institution_name, 'hours' => $found->hours, 'heading' => $found->heading, 'body' => $found->body, 'color' => $found->color, 'layout' => $this->context->elevate(fn (): ?array => $this->layouts->open($found->layout_json, $found->code)),
            'signer' => $found->signer_name === null ? null : ['name' => $found->signer_name, 'role' => $found->signer_role],
            'qr' => self::qr(str_replace('{slug}', $slug, config()->string('tenancy.institution_url'))."/certificado/{$found->code}")];
    }

    /** Una foto de la hoja, para quien abre el certificado sin cuenta. */
    public function picture(string $code, string $picture): Response
    {
        return $this->context->elevate(fn (): ?Response => $this->layouts->shows($code, $picture) ? $this->files->openPicture($picture) : null) ?? abort(404);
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
        return ['code' => $c->code, 'heading' => $c->heading, 'student' => $c->student_name, 'title' => $c->course_title, 'grade' => $c->grade, 'issued_at' => $c->issued_at, 'expires_at' => $c->expires_at, 'revoked_at' => $c->revoked_at,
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
