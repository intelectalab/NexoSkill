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
        $given = 0;
        foreach (array_filter($this->all($courseId), fn (stdClass $s): bool => $s->is_enabled) as $settings) {
            $had = DB::table('certificates')->where('course_id', $courseId)->where('setting_id', $settings->id)->when($studentId !== null, fn ($q) => $q->where('student_id', $studentId))->pluck('student_id')->flip();
            foreach ($this->missing($courseId, $studentId, $settings) as $student => $missing) {
                if ($missing['list'] === [] && ! $had->has($student)) {
                    $given += (int) $this->give($courseId, $student, $missing['grade'], $settings);
                }
            }
        }

        return $given;
    }

    /** Otro certificado para quien tiene uno anulado, por ejemplo con el nombre corregido. */
    public function again(string $courseId, string $studentId, ?string $settingId): bool
    {
        $settings = $this->one($courseId, $settingId);
        $missing = $settings === null ? null : ($this->missing($courseId, $studentId, $settings)[$studentId] ?? null);

        return $settings !== null && $missing !== null && $missing['list'] === [] && $this->give($courseId, $studentId, $missing['grade'], $settings);
    }

    /**
     * Qué le falta a cada alumno para uno de los certificados del curso.
     *
     * @param  stdClass&object{needs_pass: bool, pass_percent: string|null}  $settings
     * @return array<string, array{list: list<Missing>, grade: string|null}>
     */
    public function missing(string $courseId, ?string $studentId, stdClass $settings): array
    {
        $students = $this->standing->of($courseId, $studentId);
        $passMark = $this->results->passMark($courseId);
        $finals = $passMark === null ? [] : $this->results->finals($courseId, array_column($students, 'student_id'), closing: true);

        // Su propia nota mínima; sin ella, la de aprobar del curso
        $own = $settings->pass_percent === null ? null : (float) $settings->pass_percent;
        $reached = fn (?array $final): bool => $own === null ? $final['passes'] ?? false : ($final['percent'] ?? null) !== null && $final['percent'] >= $own - 1e-9;
        $needed = $passMark === null || $own === null ? $passMark : $this->results->shown($courseId, $own);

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
            } elseif ($settings->needs_pass && $passMark !== null && ! $reached($final)) {
                $list[] = ['kind' => 'GRADE', 'grade' => $final['shown'] ?? null, 'needed' => $needed];
            }
            // Se lo dijeron antes de comprar: se entrega al completar los pagos
            isset($owing[$s['student_id']]) && $list[] = ['kind' => 'PAYMENT'];
            $missing[$s['student_id']] = ['list' => $list, 'grade' => $final['shown'] ?? null];
        }

        return $missing;
    }

    /** @return list<stdClass&object{id: string, name: string, is_enabled: bool, needs_pass: bool, pass_percent: string|null, hours: int|null, valid_months: int|null, signer_name: string|null, signer_role: string|null, template_id: string|null}> los que da el curso, en su orden */
    public function all(string $courseId): array
    {
        /** @var list<stdClass&object{id: string, name: string, is_enabled: bool, needs_pass: bool, pass_percent: string|null, hours: int|null, valid_months: int|null, signer_name: string|null, signer_role: string|null, template_id: string|null}> */
        return array_values(DB::table('certificate_settings')->where('course_id', $courseId)->orderBy('position')->orderBy('id')->get(['id', 'name', 'is_enabled', 'needs_pass', 'pass_percent', 'hours', 'valid_months', 'signer_name', 'signer_role', 'template_id'])->all());
    }

    /** @return (stdClass&object{id: string, needs_pass: bool, pass_percent: string|null, hours: int|null, valid_months: int|null, signer_name: string|null, signer_role: string|null, template_id: string|null})|null */
    private function one(string $courseId, ?string $id): ?stdClass
    {
        $all = $this->all($courseId);

        return array_values(array_filter($all, fn (stdClass $s): bool => $s->id === $id))[0] ?? ($id === null ? $all[0] ?? null : null);
    }

    /** @param stdClass&object{id: string, hours: int|null, valid_months: int|null, signer_name: string|null, signer_role: string|null, template_id: string|null} $settings  lo que el curso deja vacío sale de su plantilla */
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
                'tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'setting_id' => $settings->id, 'student_id' => $studentId, 'code' => $code, 'student_name' => "{$person['first_name']} {$person['last_name']}",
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
