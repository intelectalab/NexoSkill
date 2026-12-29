<?php

declare(strict_types=1);

namespace App\Modules\Certificates\Application;

use App\Modules\Assessment\Application\Contracts\CourseResults;
use App\Modules\Certificates\Domain\Events\CertificateIssued;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Courses\Application\Contracts\PaidModules;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * Cuándo un curso está terminado, y su certificado. El alumno que pregunta qué le falta y el servidor que
 * lo entrega usan el mismo cálculo.
 *
 * @phpstan-type Missing array{kind: 'EMPTY'|'ITEMS'|'GRADE'|'REVIEW'|'PAYMENT', done?: int, total?: int, grade?: string|null, needed?: string|null}
 */
final readonly class Issuer
{
    /** Sin letras que se confunden al dictarlas: I, L, O ni 0, 1. */
    private const string LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

    public function __construct(private TenantContext $context, private CourseStanding $standing, private CourseResults $results, private CourseDirectory $courses, private StudentDirectory $people, private Templates $templates, private PaidModules $modules) {}

    /** Da el certificado a quien ya cumple y nunca tuvo uno. A quien se lo anularon, solo su docente puede darle otro. */
    public function issue(string $courseId, ?string $studentId = null): int
    {
        $settings = $this->settings($courseId);
        if (! $settings->is_enabled) {
            return 0;
        }
        $had = DB::table('certificates')->where('course_id', $courseId)->when($studentId !== null, fn ($q) => $q->where('student_id', $studentId))->pluck('student_id')->flip();
        $given = 0;
        foreach ($this->missing($courseId, $studentId) as $student => $missing) {
            if ($missing['list'] === [] && ! $had->has($student)) {
                $given += (int) $this->give($courseId, $student, $missing['grade'], $settings);
            }
        }

        return $given;
    }

    /** Otro certificado para quien tiene uno anulado, por ejemplo con el nombre corregido. */
    public function again(string $courseId, string $studentId): bool
    {
        $missing = $this->missing($courseId, $studentId)[$studentId] ?? null;

        return $missing !== null && $missing['list'] === [] && $this->give($courseId, $studentId, $missing['grade'], $this->settings($courseId));
    }

    /**
     * Qué le falta a cada alumno del curso.
     *
     * @return array<string, array{list: list<Missing>, grade: string|null}>
     */
    public function missing(string $courseId, ?string $studentId = null): array
    {
        $settings = $this->settings($courseId);
        $students = $this->standing->of($courseId, $studentId);
        $passMark = $this->results->passMark($courseId);
        $finals = $passMark === null ? [] : $this->results->finals($courseId, array_column($students, 'student_id'), closing: true);

        $owing = array_flip($this->modules->owing($courseId));
        $missing = [];
        foreach ($students as $s) {
            $final = $finals[$s['student_id']] ?? null;
            $list = [];
            if ($s['required'] === 0) {
                $list[] = ['kind' => 'EMPTY'];
            } elseif ($s['finished'] < $s['required']) {
                $list[] = ['kind' => 'ITEMS', 'done' => $s['finished'], 'total' => $s['required']];
            }
            if (($final['waiting'] ?? 0) > 0) {
                $list[] = ['kind' => 'REVIEW', 'total' => $final['waiting']];
            } elseif ($settings->needs_pass && $passMark !== null && ! ($final['passes'] ?? false)) {
                $list[] = ['kind' => 'GRADE', 'grade' => $final['shown'] ?? null, 'needed' => $passMark];
            }
            // Se lo dijeron antes de comprar: se entrega al completar los pagos
            isset($owing[$s['student_id']]) && $list[] = ['kind' => 'PAYMENT'];
            $missing[$s['student_id']] = ['list' => $list, 'grade' => $final['shown'] ?? null];
        }

        return $missing;
    }

    /** @return stdClass&object{is_enabled: bool, needs_pass: bool, hours: int|null, valid_months: int|null, signer_name: string|null, signer_role: string|null, template_id: string|null} */
    public function settings(string $courseId): stdClass
    {
        /** @var stdClass&object{is_enabled: bool, needs_pass: bool, hours: int|null, valid_months: int|null, signer_name: string|null, signer_role: string|null, template_id: string|null} */
        return DB::table('certificate_settings')->where('course_id', $courseId)->first(['is_enabled', 'needs_pass', 'hours', 'valid_months', 'signer_name', 'signer_role', 'template_id'])
            ?? (object) ['is_enabled' => false, 'needs_pass' => true, 'hours' => null, 'valid_months' => null, 'signer_name' => null, 'signer_role' => null, 'template_id' => null];
    }

    /** @param stdClass&object{hours: int|null, valid_months: int|null, signer_name: string|null, signer_role: string|null, template_id: string|null} $settings  lo que el curso deja vacío sale de su plantilla */
    private function give(string $courseId, string $studentId, ?string $grade, stdClass $settings): bool
    {
        // Un apodo no es a quien se le certifica algo
        if ($this->context->elevate(fn (): bool => DB::table('guests')->where('user_id', $studentId)->exists())) {
            return false;
        }
        $person = $this->people->describe([$studentId])[$studentId] ?? abort(404);
        $title = (string) ($this->courses->published($courseId)['course']['title'] ?? '');
        $code = self::code();

        return $this->context->elevate(fn (): bool => DB::transaction(function () use ($courseId, $studentId, $grade, $settings, $person, $title, $code): bool {
            $look = DB::table('certificate_templates')->where('id', $settings->template_id ?? $this->templates->standard())->sole();
            // La base guarda uno solo vigente: si otra petición llegó antes, esta no inserta nada
            $new = DB::table('certificates')->insertOrIgnore([
                'tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'student_id' => $studentId, 'code' => $code, 'student_name' => "{$person['first_name']} {$person['last_name']}",
                'course_title' => $title, 'institution_name' => DB::table('tenants')->value('name'), 'grade' => $grade, 'hours' => $settings->hours ?? $look->hours,
                'signer_name' => $settings->signer_name ?? $look->signer_name, 'signer_role' => $settings->signer_name === null ? $look->signer_role : $settings->signer_role, 'heading' => $look->title, 'body' => $look->body, 'color' => $look->color, 'layout_json' => $look->layout_json,
                'issued_at' => now(), 'expires_at' => $settings->valid_months === null ? null : now()->addMonthsNoOverflow($settings->valid_months),
            ]) > 0;
            if ($new) {
                event(new CertificateIssued($studentId, $title, $code));
            }

            return $new;
        }));
    }

    private static function code(): string
    {
        $letters = '';
        for ($i = 0; $i < 12; $i++) {
            $letters .= self::LETTERS[random_int(0, strlen(self::LETTERS) - 1)];
        }

        return implode('-', str_split($letters, 4));
    }
}
