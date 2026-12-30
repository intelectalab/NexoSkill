<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application;

use App\Modules\Assessment\Domain\CourseGrade;
use App\Modules\Assessment\Domain\GradingScale;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Lti\Application\Contracts\ExternalItems;
use App\Modules\Questions\Application\Contracts\QuizResults;
use App\Modules\Scorm\Application\Contracts\ScormResults;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * Las notas de un curso. El alumno y el docente las leen de aquí, así que ven lo mismo: salen de la versión
 * publicada y el promedio lo calcula solo CourseGrade.
 *
 * @phpstan-type Item array{id: string, type: string, title: string, policy: string, weight: float, group: string|null, substitute: bool, replaces: string|null}
 * @phpstan-type Rules array{items: list<Item>, groups: list<array{id: string, name: string, weight: float, drop_lowest: int}>, zero: bool, round: bool, rule: 'LOWEST'|'FIXED', scale: GradingScale}
 * @phpstan-type Cell array{percent: float|null, state: string, changed: bool}
 */
final readonly class Gradebook
{
    /** Llevan nota solo si el docente lo pide. */
    private const array OPTIONAL = ['SCORM', 'EXTERNAL', 'FORUM'];

    public function __construct(private TenantContext $context, private CourseDirectory $courses, private QuizResults $quizzes, private Overrides $overrides, private Scales $scales, private ScormResults $packages, private ExternalItems $tools, private ForumMarks $forums) {}

    /** Lo que se califica en el borrador: cuestionarios, tareas, y los paquetes SCORM, herramientas externas y foros con nota. */
    public static function graded(Builder $activities, string $table = 'course_activities'): Builder
    {
        return $activities->where(fn (Builder $q) => $q->whereIn("$table.type", ['QUIZ', 'TASK'])
            ->orWhere(fn (Builder $q) => $q->whereIn("$table.type", self::OPTIONAL)->where("$table.settings_json->policy", '<>', 'NONE')));
    }

    /**
     * Qué se califica y con qué peso.
     *
     * @param  array<string, mixed>|null  $grading  para probar otros pesos sin publicarlos
     * @return Rules|null null: el curso todavía no se publicó
     */
    public function rules(string $courseId, ?array $grading = null): ?array
    {
        $snapshot = $this->courses->lastPublished($courseId);
        if ($snapshot === null) {
            return null;
        }
        $grading ??= $snapshot['grading'] ?? [];
        /** @var array<string, array{weight: float|int, group: string|null, substitute: bool, replaces: string|null}> $weights */
        $weights = (array) ($grading['items'] ?? []);
        $grouped = ($grading['mode'] ?? 'SINGLE') === 'GROUPED';
        /** @var list<array{id: string, name: string, weight: float|int, drop_lowest: int}> $groups */
        $groups = $grouped ? $grading['groups'] ?? [] : [];

        $items = [];
        foreach ($snapshot['sections'] as $section) {
            foreach ($section['items'] as $item) {
                // Lo oculto no se muestra ni cuenta
                if ($item['hidden'] || ! (in_array($item['type'], ['QUIZ', 'TASK'], true) || (in_array($item['type'], self::OPTIONAL, true) && ($item['content']['policy'] ?? 'NONE') !== 'NONE'))) {
                    continue;
                }
                $own = $weights[$item['id']] ?? null;
                $items[] = ['id' => $item['id'], 'type' => $item['type'], 'title' => $item['title'], 'policy' => $item['content']['policy'] ?? 'BEST', 'weight' => (float) ($own['weight'] ?? 0),
                    'group' => $own['group'] ?? null, 'substitute' => $own['substitute'] ?? false, 'replaces' => $own['replaces'] ?? null];
            }
        }
        $rule = $this->context->elevate(fn () => DB::scalar('select app.substitute_rule(?)', [$courseId]));

        return ['items' => $items, 'groups' => array_map(fn (array $g): array => [...$g, 'weight' => (float) $g['weight']], $groups), 'zero' => ($grading['pending'] ?? 'EXCLUDE') === 'ZERO',
            'round' => (bool) ($grading['round'] ?? false), 'rule' => $rule === 'FIXED' ? 'FIXED' : 'LOWEST', 'scale' => $this->scales->get($grading['scale_id'] ?? null)];
    }

    /**
     * La nota de cada alumno en cada elemento.
     *
     * @param  Rules  $rules
     * @param  list<string>  $studentIds
     * @return array<string, array<string, Cell>> por alumno y elemento
     */
    public function cells(string $courseId, array $rules, array $studentIds): array
    {
        $quizzes = array_column(array_filter($rules['items'], fn (array $i): bool => $i['type'] === 'QUIZ'), 'policy', 'id');
        $tasks = array_column(array_filter($rules['items'], fn (array $i): bool => $i['type'] === 'TASK'), 'id');
        $attempts = $this->quizzes->grades($quizzes, $studentIds);
        $works = $this->packages->grades(array_column(array_filter($rules['items'], fn (array $i): bool => $i['type'] === 'SCORM'), 'policy', 'id'), $studentIds)
            + $this->tools->grades(array_column(array_filter($rules['items'], fn (array $i): bool => $i['type'] === 'EXTERNAL'), 'id'), $studentIds)
            + $this->forums->of(array_column(array_filter($rules['items'], fn (array $i): bool => $i['type'] === 'FORUM'), 'id'), $studentIds);
        foreach ($this->context->elevate(fn () => DB::table('task_submissions')->whereIn('activity_id', $tasks)->whereIn('student_id', $studentIds)->get(['activity_id', 'student_id', 'status', 'final_percent'])) as $w) {
            /** @var stdClass $w */
            $works[$w->activity_id][$w->student_id] = ['percent' => $w->status === 'GRADED' ? (float) $w->final_percent : null,
                'state' => ['GRADED' => 'DONE', 'SUBMITTED' => 'REVIEW', 'RETURNED' => 'RETURNED'][$w->status] ?? 'OPEN'];
        }
        $changed = $this->overrides->current($courseId, $studentIds);

        $cells = [];
        foreach ($studentIds as $student) {
            foreach ($rules['items'] as $item) {
                $own = $attempts[$item['id']][$student] ?? $works[$item['id']][$student] ?? ['percent' => null, 'state' => 'NONE'];
                $mine = $changed[$item['id']][$student] ?? null;
                $cells[$student][$item['id']] = $mine === null ? [...$own, 'changed' => false] : ['percent' => $mine, 'state' => 'DONE', 'changed' => true];
            }
        }

        return $cells;
    }

    /**
     * @param  Rules  $rules
     * @param  array<string, Cell>  $cells  las de un alumno
     * @return array{percent: float|null, notes: array<string, string>}
     */
    public function final(array $rules, array $cells): array
    {
        $items = [];
        foreach ($rules['items'] as $item) {
            // Lo entregado que espera al docente no cuenta como cero, aunque lo pendiente sí
            if ($cells[$item['id']]['state'] !== 'REVIEW' || ! $rules['zero']) {
                $items[] = [...$item, 'percent' => $cells[$item['id']]['percent']];
            }
        }

        return CourseGrade::final($items, $rules['groups'], $rules['zero'], $rules['round'] ? $rules['scale']->max : null, $rules['rule']);
    }

    /**
     * Qué necesita como mínimo en todo lo que le falta para aprobar.
     *
     * @param  Rules  $rules
     * @param  array<string, Cell>  $cells
     * @return array{state: string, percent?: float} state: NONE (no falta nada), SURE (ya aprobó), NEEDS o IMPOSSIBLE
     */
    public function needed(array $rules, array $cells): array
    {
        $weighs = array_column($rules['groups'], 'weight', 'id');
        $missing = array_column(array_filter($rules['items'], fn (array $i): bool => $cells[$i['id']]['percent'] === null && ! $i['substitute'] && $i['weight'] > 0
            && ($rules['groups'] === [] || ($weighs[$i['group'] ?? ''] ?? 0) > 0)), 'id');
        if ($missing === []) {
            return ['state' => 'NONE'];
        }
        $with = function (float $percent) use ($rules, $cells, $missing): bool {
            foreach ($missing as $id) {
                $cells[$id] = ['percent' => $percent, 'state' => 'DONE', 'changed' => false];
            }
            $final = $this->final($rules, $cells)['percent'];

            return $final !== null && $rules['scale']->passes($final);
        };
        if ($with(0)) {
            return ['state' => 'SURE'];
        }
        if (! $with(100)) {
            return ['state' => 'IMPOSSIBLE'];
        }
        [$low, $high] = [0.0, 100.0];
        for ($i = 0; $i < 24; $i++) {
            $middle = ($low + $high) / 2;
            $with($middle) ? $high = $middle : $low = $middle;
        }

        return ['state' => 'NEEDS', 'percent' => $high];
    }

    /**
     * Cuánto vale cada elemento de la nota final, en porcentaje.
     *
     * @param  Rules  $rules
     * @return array<string, float>
     */
    public static function shares(array $rules): array
    {
        $own = array_filter($rules['items'], fn (array $i): bool => ! $i['substitute'] && $i['weight'] > 0);
        $shares = [];
        if ($rules['groups'] === []) {
            $total = array_sum(array_column($own, 'weight'));
            foreach ($own as $item) {
                $shares[$item['id']] = round(100 * $item['weight'] / $total, 1);
            }

            return $shares;
        }
        // Un grupo sin nada adentro no reparte
        $inside = [];
        foreach ($own as $item) {
            $inside[$item['group'] ?? ''] = ($inside[$item['group'] ?? ''] ?? 0) + $item['weight'];
        }
        $weights = array_column(array_filter($rules['groups'], fn (array $g): bool => isset($inside[$g['id']])), 'weight', 'id');
        $total = array_sum($weights);
        foreach ($own as $item) {
            $group = $item['group'] ?? '';
            if (($weights[$group] ?? 0) > 0) {
                $shares[$item['id']] = round(100 * $weights[$group] / $total * $item['weight'] / $inside[$group], 1);
            }
        }

        return $shares;
    }
}
