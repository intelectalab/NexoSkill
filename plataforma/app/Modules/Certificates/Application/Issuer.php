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
        $all = array_values(array_filter($this->all($courseId), fn (stdClass $s): bool => $s->is_enabled && $s->delivery !== 'HAND'));
        $turns = $all === [] ? [] : $this->turns($courseId, $studentId);
        foreach ($all as $settings) {
            $dated = $settings->delivery === 'DATE';
            // El día que toca se reparte a todo el curso a la vez; después solo falta quien debía un pago
            if ($dated && ($settings->give_on > $this->today() || ($studentId !== null && $settings->dated_at === null))) {
                continue;
            }
            $onTime = $dated && $settings->dated_at !== null ? DB::table('enrollments')->where('course_id', $courseId)->where('enrolled_at', '<=', $settings->dated_at)->pluck('student_id')->flip() : null;
            $had = DB::table('certificates')->where('course_id', $courseId)->where('setting_id', $settings->id)->when($studentId !== null, fn ($q) => $q->where('student_id', $studentId))->pluck('student_id')->flip();
            foreach ($this->missing($courseId, $studentId, $settings) as $student => $missing) {
                if ($missing['list'] === [] && ! $had->has($student) && self::fits($turns, $settings->id, $student) && ($onTime === null || $onTime->has($student))) {
                    $given += (int) $this->give($courseId, $student, $missing['grade'], $settings);
                }
            }
            if ($dated && $settings->dated_at === null) {
                DB::table('certificate_settings')->where('id', $settings->id)->update(['dated_at' => now()]);
            }
        }

        return $given;
    }

    /** @return list<string> los cursos con un certificado cuya fecha ya llegó y que todavía no se repartió */
    public function due(): array
    {
        /** @var list<string> */
        return DB::table('certificate_settings')->where('is_enabled', true)->where('delivery', 'DATE')->whereNull('dated_at')->where('give_on', '<=', $this->today())->distinct()->pluck('course_id')->all();
    }

    /**
     * Lo entrega una persona, desde Participantes. A quien ya tiene uno vigente no se le da otro.
     *
     * @param  list<string>  $people
     * @return int cuántos se dieron
     */
    public function hand(string $courseId, string $settingId, array $people): int
    {
        $settings = $this->one($courseId, $settingId);
        if ($settings === null || ! $settings->is_enabled || $settings->delivery === 'FINISH') {
            return 0;
        }
        $given = 0;
        $turns = $this->turns($courseId);
        $missing = $this->missing($courseId, null, $settings);
        foreach (array_unique($people) as $person) {
            if (($missing[$person]['list'] ?? null) === [] && self::fits($turns, $settings->id, $person)) {
                $given += (int) $this->give($courseId, $person, null, $settings);
            }
        }

        return $given;
    }

    /** El día de hoy donde está la institución. */
    public function today(): string
    {
        return now()->setTimezone((string) ($this->context->elevate(fn (): mixed => DB::table('tenant_settings')->value('timezone')) ?? 'America/Lima'))->toDateString();
    }

    /**
     * A quién le toca cada certificado del curso. Gana lo más preciso: quien está en una sección que tiene el suyo recibe
     * los de su sección; si no, los de su papel; si no, los de todos. Entre dos secciones, la que esté antes. Los que son para
     * los mismos se dan todos: «Participación» y «Aprobación». Los que se entregan a mano no quitan ni ceden el lugar.
     *
     * @return array<string, array<string, true>>|null por certificado, las personas. Null: cualquiera del curso, como siempre
     */
    public function turns(string $courseId, ?string $personId = null): ?array
    {
        $all = array_values(array_filter($this->all($courseId), fn (stdClass $s): bool => $s->is_enabled));
        if (array_filter($all, fn (stdClass $s): bool => $s->audience !== 'ALL' || $s->delivery !== 'FINISH') === []) {
            return null;
        }

        return $this->context->elevate(function () use ($courseId, $personId, $all): array {
            $people = $this->people($courseId, $personId);
            $linked = array_column($this->standing->groups($courseId), 'id');
            $groups = [];
            foreach (array_unique(array_filter(array_column($all, 'group_id'))) as $group) {
                $groups[$group] = in_array($group, $linked, true) ? array_flip($this->standing->among([$group], array_keys($people))) : [];
            }
            $turns = array_fill_keys(array_column($all, 'id'), []);
            foreach ($people as $person => $staff) {
                $best = null;
                $own = [];
                foreach ($all as $s) {
                    $fits = match ($s->audience) {
                        'STUDENTS' => ! $staff,
                        'STAFF' => $staff,
                        'GROUP' => isset($groups[$s->group_id ?? ''][$person]),
                        default => true,
                    };
                    if (! $fits || ($staff && $s->delivery === 'FINISH')) {
                        continue;
                    }
                    if ($s->delivery === 'HAND') {
                        $turns[$s->id][$person] = true;

                        continue;
                    }
                    $rank = ['GROUP' => 0, 'STUDENTS' => 1, 'STAFF' => 1][$s->audience] ?? 2;
                    $best = $best === null || $rank < $best[0] ? [$rank, $s->group_id] : $best;
                    $own[] = [$s->id, [$rank, $s->group_id]];
                }
                foreach ($own as [$id, $for]) {
                    $for === $best && $turns[$id][$person] = true;
                }
            }

            return $turns;
        });
    }

    /** @param array<string, array<string, true>>|null $turns */
    public static function fits(?array $turns, string $settingId, string $personId): bool
    {
        return $turns === null || isset($turns[$settingId][$personId]);
    }

    /** @return array<string, bool> quienes están o estuvieron hasta su última fecha; true: es del personal del curso */
    private function people(string $courseId, ?string $personId): array
    {
        /** @var list<string> $staff */
        $staff = DB::table('course_teachers')->where('course_id', $courseId)->when($personId !== null, fn ($q) => $q->where('user_id', $personId))->pluck('user_id')->all();
        /** @var list<string> $students */
        $students = DB::table('enrollments')->where('course_id', $courseId)->whereIn('status', ['ACTIVE', 'ENDED'])->when($personId !== null, fn ($q) => $q->where('student_id', $personId))->pluck('student_id')->all();

        return [...array_fill_keys($staff, true), ...array_fill_keys($students, false)];
    }

    /** Otro certificado para quien tiene uno anulado, por ejemplo con el nombre corregido. */
    public function again(string $courseId, string $studentId, ?string $settingId): bool
    {
        $settings = $this->one($courseId, $settingId);
        $missing = $settings === null ? null : ($this->missing($courseId, $studentId, $settings)[$studentId] ?? null);

        return $settings !== null && $missing !== null && $missing['list'] === [] && $this->give($courseId, $studentId, $missing['grade'], $settings);
    }

    /**
     * Qué le falta a cada persona para uno de los certificados del curso, sin mirar a quién le toca. Los que no son por
     * terminar no piden avance ni nota, y tampoco la muestran.
     *
     * @param  stdClass&object{needs_pass: bool, pass_percent: string|null, delivery: string}  $settings
     * @return array<string, array{list: list<Missing>, grade: string|null}>
     */
    public function missing(string $courseId, ?string $studentId, stdClass $settings): array
    {
        $owing = array_flip($this->modules->owing($courseId));
        if ($settings->delivery !== 'FINISH') {
            $missing = [];
            foreach (array_keys($this->context->elevate(fn (): array => $this->people($courseId, $studentId))) as $person) {
                $missing[$person] = ['list' => isset($owing[$person]) ? [['kind' => 'PAYMENT']] : [], 'grade' => null];
            }

            return $missing;
        }
        $students = $this->standing->of($courseId, $studentId);
        $passMark = $this->results->passMark($courseId);
        $finals = $passMark === null ? [] : $this->results->finals($courseId, array_column($students, 'student_id'), closing: true);

        // Su propia nota mínima; sin ella, la de aprobar del curso
        $own = $settings->pass_percent === null ? null : (float) $settings->pass_percent;
        $reached = fn (?array $final): bool => $own === null ? $final['passes'] ?? false : ($final['percent'] ?? null) !== null && $final['percent'] >= $own - 1e-9;
        $needed = $passMark === null || $own === null ? $passMark : $this->results->shown($courseId, $own);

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

    /** @return list<stdClass&object{id: string, name: string, is_enabled: bool, needs_pass: bool, pass_percent: string|null, hours: int|null, valid_months: int|null, signer_name: string|null, signer_role: string|null, template_id: string|null, audience: string, group_id: string|null, delivery: string, give_on: string|null, dated_at: string|null}> los que da el curso, en su orden */
    public function all(string $courseId): array
    {
        /** @var list<stdClass&object{id: string, name: string, is_enabled: bool, needs_pass: bool, pass_percent: string|null, hours: int|null, valid_months: int|null, signer_name: string|null, signer_role: string|null, template_id: string|null, audience: string, group_id: string|null, delivery: string, give_on: string|null, dated_at: string|null}> */
        return array_values(DB::table('certificate_settings')->where('course_id', $courseId)->orderBy('position')->orderBy('id')->get(['id', 'name', 'is_enabled', 'needs_pass', 'pass_percent', 'hours', 'valid_months', 'signer_name', 'signer_role', 'template_id', 'audience', 'group_id', 'delivery', 'give_on', 'dated_at'])->all());
    }

    /** @return (stdClass&object{id: string, is_enabled: bool, delivery: string, needs_pass: bool, pass_percent: string|null, hours: int|null, valid_months: int|null, signer_name: string|null, signer_role: string|null, template_id: string|null})|null */
    private function one(string $courseId, ?string $id): ?stdClass
    {
        $all = $this->all($courseId);

        return array_values(array_filter($all, fn (stdClass $s): bool => $s->id === $id))[0] ?? ($id === null ? $all[0] ?? null : null);
    }

    /** @param stdClass&object{id: string, delivery: string, hours: int|null, valid_months: int|null, signer_name: string|null, signer_role: string|null, template_id: string|null} $settings  lo que el curso deja vacío sale de su plantilla */
    private function give(string $courseId, string $studentId, ?string $grade, stdClass $settings): bool
    {
        // Un apodo no es a quien se le certifica algo
        if ($this->context->elevate(fn (): bool => DB::table('guests')->where('user_id', $studentId)->exists())) {
            return false;
        }
        $person = $this->people->describe([$studentId])[$studentId] ?? abort(404);
        // Un curso que ya se cerró puede estar oculto, o nunca haberse mostrado, y su docente recibe el suyo igual
        $title = $this->context->elevate(fn (): string => (string) ($this->courses->lastPublished($courseId)['course']['title'] ?? $this->courses->titles([$courseId])[$courseId] ?? ''));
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
                event(new CertificateIssued($studentId, $title, $code, $settings->delivery === 'FINISH'));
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
