<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application;

use App\Modules\Assessment\Application\Contracts\GradedItems;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Los pesos de un curso. Son parte del borrador: los alumnos los ven al publicar. */
final readonly class GradingSettings
{
    public function __construct(private TenantContext $context, private CourseDirectory $courses, private Gradebook $book, private GradedItems $items) {}

    /** @return array<string, mixed> */
    public function show(string $courseId): array
    {
        $rule = DB::table('tenant_settings')->sole(['substitute_rule', 'teachers_set_substitute']);
        $grading = $this->items->grading($courseId);
        $activities = Gradebook::graded(DB::table('course_activities as a')->join('course_sections as s', 's.id', '=', 'a.section_id')->where('a.course_id', $courseId), 'a')
            ->orderBy('s.position')->orderBy('a.position')->get(['a.id', 'a.type', 'a.title']);
        $weights = (array) $grading['items'];

        return [...$grading, 'attendance' => $grading['attendance'] ?? null,
            'items' => $activities->map(fn (stdClass $a): array => ['id' => $a->id, 'type' => $a->type, 'title' => $a->title, ...$weights[$a->id]])->all(),
            'substitute_rule' => DB::scalar('select app.substitute_rule(?)', [$courseId]), 'can_set_substitute' => $rule->teachers_set_substitute,
        ];
    }

    /** @param array<string, mixed> $data */
    public function save(string $courseId, array $data): void
    {
        $clean = $this->check($courseId, $data);

        DB::transaction(function () use ($courseId, $clean): void {
            $tenant = $this->context->tenantId();
            DB::table('courses')->where('id', $courseId)->update(['grading_mode' => $clean['mode'], 'pending_as' => $clean['pending'], 'round_final' => $clean['round'], 'grade_scale_id' => $clean['scale_id'],
                'attendance_grading' => $clean['attendance'] === null ? null : json_encode($clean['attendance'], JSON_THROW_ON_ERROR)]);
            if (isset($clean['substitute_rule']) && DB::table('tenant_settings')->value('teachers_set_substitute')) {
                DB::table('courses')->where('id', $courseId)->update(['substitute_rule' => $clean['substitute_rule']]);
            }
            DB::table('course_activities')->where('course_id', $courseId)->update(['grade_group_id' => null]);
            DB::table('grade_groups')->where('course_id', $courseId)->delete();
            foreach ($clean['groups'] as $position => $g) {
                DB::table('grade_groups')->insert(['id' => $g['id'], 'tenant_id' => $tenant, 'course_id' => $courseId, 'name' => $g['name'], 'weight' => $g['weight'], 'drop_lowest' => $g['drop_lowest'], 'position' => $position]);
            }
            foreach ($clean['items'] as $id => $i) {
                DB::table('course_activities')->where('id', $id)->update(['weight' => $i['weight'], 'grade_group_id' => $i['group'], 'is_substitute' => $i['substitute'], 'replaces_activity_id' => $i['replaces']]);
            }
            DB::table('audit_events')->insert(['tenant_id' => $tenant, 'actor_user_id' => $this->context->userId(), 'action' => 'course.weights_changed', 'ip_address' => request()->ip(), 'subject_type' => 'course', 'subject_id' => $courseId,
                'changes_json' => json_encode($clean, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE)]);
            $this->courses->touch($courseId);
        });
    }

    /**
     * A cuántos alumnos les cambiaría el promedio si se publicaran estos pesos.
     *
     * @param  array<string, mixed>  $data
     */
    public function affected(string $courseId, array $data): int
    {
        $clean = $this->check($courseId, $data);
        $now = $this->book->rules($courseId);
        $next = $this->book->rules($courseId, $clean);
        if ($now === null || $next === null) {
            return 0;
        }
        if (isset($clean['substitute_rule'])) {
            $next['rule'] = $clean['substitute_rule'];
        }

        $students = $this->courses->students($courseId);
        $cells = $this->book->cells($courseId, $now, $students);
        // Lo que vale cada estado también cambia la casilla, no solo su peso
        $then = $now['attendance'] === $next['attendance'] ? $cells : $this->book->cells($courseId, $next, $students);

        return count(array_filter($students, fn (string $id): bool => $this->book->final($now, $cells[$id])['percent'] !== $this->book->final($next, $then[$id])['percent']));
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array{mode: string, pending: string, round: bool, scale_id: string|null, substitute_rule: 'FIXED'|'LOWEST'|null, groups: list<array{id: string, name: string, weight: float, drop_lowest: int}>, items: array<string, array{weight: float, group: string|null, substitute: bool, replaces: string|null}>, attendance: array{weight: float, group: string|null, present: float, late: float, absent: float}|null}
     */
    private function check(string $courseId, array $data): array
    {
        /** @var array{mode: string, pending: string, round?: bool, scale_id?: string|null, substitute_rule?: 'FIXED'|'LOWEST'|null, groups?: list<array{id: string, name: string, weight: int|float|string, drop_lowest: int}>, items?: list<array{id: string, weight: int|float|string, group?: string|null, substitute?: bool, replaces?: string|null}>, attendance?: array{weight: int|float|string, group?: string|null, present: int|float|string, late: int|float|string, absent: int|float|string}|null} $v */
        $v = validator($data, [
            'mode' => ['required', 'in:SINGLE,GROUPED'], 'pending' => ['required', 'in:EXCLUDE,ZERO'], 'round' => ['boolean'], 'scale_id' => ['nullable', 'uuid'], 'substitute_rule' => ['nullable', 'in:LOWEST,FIXED'],
            'groups' => ['array', 'max:12', 'required_if:mode,GROUPED'], 'groups.*.id' => ['required', 'string', 'max:40', 'distinct'], 'groups.*.name' => ['required', 'string', 'max:80'],
            'groups.*.weight' => ['required', 'decimal:0,2', 'between:0,1000'], 'groups.*.drop_lowest' => ['required', 'integer', 'between:0,5'],
            'items' => ['array', 'max:300'], 'items.*.id' => ['required', 'uuid', 'distinct'], 'items.*.weight' => ['required', 'decimal:0,2', 'between:0,1000'],
            'attendance' => ['nullable', 'array'], 'attendance.weight' => ['required_with:attendance', 'decimal:0,2', 'between:0,1000'], 'attendance.group' => ['nullable', 'string', 'max:40'],
            'attendance.present' => ['required_with:attendance', 'decimal:0,2', 'between:0,100'], 'attendance.late' => ['required_with:attendance', 'decimal:0,2', 'between:0,100'], 'attendance.absent' => ['required_with:attendance', 'decimal:0,2', 'between:0,100'],
            'items.*.group' => ['nullable', 'string'], 'items.*.substitute' => ['boolean'], 'items.*.replaces' => ['nullable', 'uuid'],
        ], ['groups.required_if' => 'Agrega al menos un grupo.', 'groups.max' => 'Hasta 12 grupos.', 'groups.*.name.*' => 'Cada grupo necesita un nombre.', '*.*.weight.*' => 'Un número de 0 a 1000.', 'groups.*.drop_lowest.*' => 'De 0 a 5.',
            'attendance.weight.*' => 'Un número de 0 a 1000.', 'attendance.present.*' => 'De 0 a 100.', 'attendance.late.*' => 'De 0 a 100.', 'attendance.absent.*' => 'De 0 a 100.'])->validate();

        if (isset($v['scale_id']) && ! DB::table('grade_scales')->where('id', $v['scale_id'])->exists()) {
            throw ValidationException::withMessages(['scale_id' => 'Elige una escala de la lista.']);
        }
        // Los grupos nuevos llegan con un nombre provisional: aquí reciben el definitivo
        $ids = [];
        $groups = [];
        foreach ($v['mode'] === 'GROUPED' ? $v['groups'] ?? [] : [] as $g) {
            $ids[$g['id']] = (string) Str::uuid7();
            $groups[] = ['id' => $ids[$g['id']], 'name' => trim($g['name']), 'weight' => (float) $g['weight'], 'drop_lowest' => (int) $g['drop_lowest']];
        }

        $known = Gradebook::graded(DB::table('course_activities')->where('course_id', $courseId)->whereNotNull('section_id'))->pluck('id')->all();
        $items = [];
        foreach ($v['items'] ?? [] as $n => $i) {
            if (! in_array($i['id'], $known, true)) {
                throw ValidationException::withMessages(['items' => 'El curso cambió mientras editabas. Recarga la página.']);
            }
            $substitute = $i['substitute'] ?? false;
            $group = $ids[$i['group'] ?? ''] ?? null;
            if ($groups !== [] && $group === null && ($substitute || (float) $i['weight'] > 0)) {
                throw ValidationException::withMessages(["items.$n.group" => 'Elige en qué grupo va.']);
            }
            $replaces = $substitute ? $i['replaces'] ?? null : null;
            if ($replaces !== null && ($replaces === $i['id'] || ! in_array($replaces, $known, true))) {
                throw ValidationException::withMessages(["items.$n.replaces" => 'Elige otra evaluación de este curso.']);
            }
            $items[$i['id']] = ['weight' => $substitute ? 0.0 : (float) $i['weight'], 'group' => $group, 'substitute' => $substitute, 'replaces' => $replaces];
        }

        // Una pantalla abierta desde antes no la manda: se queda como estaba
        $a = array_key_exists('attendance', $v) ? $v['attendance'] : ($this->items->grading($courseId)['attendance'] ?? null);
        $attendance = $a === null ? null : ['weight' => (float) $a['weight'], 'group' => $ids[$a['group'] ?? ''] ?? null, 'present' => (float) $a['present'], 'late' => (float) $a['late'], 'absent' => (float) $a['absent']];
        if ($attendance !== null && $groups !== [] && $attendance['group'] === null && $attendance['weight'] > 0) {
            throw ValidationException::withMessages(['attendance.group' => 'Elige en qué grupo va.']);
        }

        return ['mode' => $v['mode'], 'pending' => $v['pending'], 'round' => (bool) ($v['round'] ?? false), 'scale_id' => $v['scale_id'] ?? null, 'substitute_rule' => $v['substitute_rule'] ?? null, 'groups' => $groups, 'items' => $items, 'attendance' => $attendance];
    }
}
