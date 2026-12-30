<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Assessment\Application\Contracts\StudentGrades;
use App\Modules\Questions\Application\Contracts\ActivityRunner;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Lo que tiene que pasar para que se abra una actividad o un módulo: terminar otra, llegar a una nota, una fecha o
 * ser de una sección. Se combinan con «todas» o con «cualquiera». Se suman a las fechas, al orden y a los pagos.
 *
 * @phpstan-type One array{kind: string, item?: string, min?: int|null, max?: int|null, at?: string, group?: string}
 * @phpstan-type Set array{join: string, list: list<One>}
 */
final readonly class Conditions
{
    private const int MOST = 10;

    public function __construct(private StudentGrades $grades, private ActivityRunner $runner) {}

    /**
     * Lo que llegó del formulario, comprobado.
     *
     * @param  string|null  $itemId  la actividad que se está guardando: no puede esperarse a sí misma
     * @return Set|null null: sin condiciones
     */
    public static function clean(string $courseId, ?string $itemId, mixed $data, string $field): ?array
    {
        if (! is_array($data) || ($data['list'] ?? []) === []) {
            return null;
        }
        $item = ['required_if:list.*.kind,DONE,GRADE', 'nullable', 'uuid', Rule::exists('course_items', 'id')->where('course_id', $courseId), ...($itemId === null ? [] : [Rule::notIn([$itemId])])];
        $percent = ['nullable', 'integer', 'between:0,100'];
        $check = validator($data, [
            'join' => ['required', 'in:ALL,ANY'], 'list' => ['array', 'max:'.self::MOST], 'list.*.kind' => ['required', 'in:DONE,GRADE,FROM,GROUP'],
            'list.*.item' => $item, 'list.*.min' => $percent, 'list.*.max' => $percent,
            'list.*.at' => ['required_if:list.*.kind,FROM', 'nullable', 'date'],
            'list.*.group' => ['required_if:list.*.kind,GROUP', 'nullable', 'uuid', Rule::exists('course_groups', 'group_id')->where('course_id', $courseId)],
        ], [
            'list.max' => 'Puedes poner hasta '.self::MOST.' condiciones.', 'list.*.item.*' => 'Elige otra actividad de este curso.', 'list.*.min.*' => 'De 0 a 100.', 'list.*.max.*' => 'De 0 a 100.',
            'list.*.at.*' => 'Elige una fecha y hora.', 'list.*.group.*' => 'Elige una sección de este curso.',
        ]);
        if ($check->fails()) {
            throw ValidationException::withMessages(collect($check->errors()->messages())->mapWithKeys(fn (array $m, string $name): array => ["$field.$name" => $m])->all());
        }
        $list = [];
        foreach (array_values($data['list']) as $n => $one) {
            $min = isset($one['min']) ? (int) $one['min'] : null;
            $max = isset($one['max']) ? (int) $one['max'] : null;
            if ($one['kind'] === 'GRADE' && (($min === null && $max === null) || ($min !== null && $max !== null && $min > $max))) {
                throw ValidationException::withMessages(["$field.list.$n.min" => $min === null ? 'Escribe desde qué nota o hasta cuál.' : 'La nota mínima no puede ser mayor que la máxima.']);
            }
            $list[] = match ($one['kind']) {
                'DONE' => ['kind' => 'DONE', 'item' => (string) $one['item']],
                'GRADE' => ['kind' => 'GRADE', 'item' => (string) $one['item'], 'min' => $min, 'max' => $max],
                'FROM' => ['kind' => 'FROM', 'at' => Carbon::parse($one['at'])->utc()->toIso8601String()],
                default => ['kind' => 'GROUP', 'group' => (string) $one['group']],
            };
        }

        return ['join' => (string) $data['join'], 'list' => $list];
    }

    /** @param Set|null $set */
    public static function encode(?array $set): ?string
    {
        return $set === null ? null : json_encode($set, JSON_THROW_ON_ERROR);
    }

    /** @return Set|null */
    public static function decode(mixed $json): ?array
    {
        /** @var Set|null */
        return is_string($json) ? json_decode($json, true, flags: JSON_THROW_ON_ERROR) : null;
    }

    /** Dos actividades que se esperan una a la otra no se abrirían nunca. Corre después de guardar, dentro de la misma transacción. */
    public static function refuseCircles(string $courseId, string $field): void
    {
        $waits = [];
        foreach (DB::table('course_items as i')->join('course_sections as s', 's.id', '=', 'i.section_id')->leftJoin('course_item_rules as x', fn ($j) => $j->whereRaw('coalesce(x.resource_id, x.activity_id) = i.id'))
            ->leftJoin('course_item_prerequisites as p', 'p.rule_id', '=', 'x.id')->leftJoin('course_item_rules as q', 'q.id', '=', 'p.required_rule_id')
            ->where('i.course_id', $courseId)->selectRaw('i.id, x.conditions_json as own, s.conditions_json as of_section, coalesce(q.resource_id, q.activity_id) as after')->get() as $row) {
            $waits[(string) $row->id] = array_filter([$row->after, ...array_column(self::decode($row->own)['list'] ?? [], 'item'), ...array_column(self::decode($row->of_section)['list'] ?? [], 'item')]);
        }
        $state = [];
        $visit = function (string $id) use (&$visit, &$state, $waits): bool {
            if (isset($state[$id])) {
                return $state[$id] === 'open';
            }
            $state[$id] = 'open';
            foreach ($waits[$id] ?? [] as $other) {
                if ($visit($other)) {
                    return true;
                }
            }
            $state[$id] = 'shut';

            return false;
        };
        foreach (array_keys($waits) as $id) {
            if ($visit($id)) {
                throw ValidationException::withMessages([$field => 'Esa condición forma un círculo: ninguna de las dos se abriría nunca.']);
            }
        }
    }

    /**
     * Las condiciones para la copia: lo que apuntaba a otra actividad apunta a la suya.
     *
     * @param  Set|null  $set
     * @param  callable(string): ?string  $item  null: allá no está, y esa condición no va
     * @param  list<string>  $groups  las secciones del curso de destino
     * @return array{Set|null, bool} y si se perdió una condición de sección
     */
    public static function carried(?array $set, callable $item, array $groups): array
    {
        $list = [];
        $lost = false;
        foreach ($set['list'] ?? [] as $one) {
            $to = isset($one['item']) ? $item($one['item']) : null;
            if ($one['kind'] === 'GROUP' && ! in_array($one['group'] ?? '', $groups, true)) {
                $lost = true;
            } elseif (! isset($one['item']) || $to !== null) {
                $list[] = $to === null ? $one : [...$one, 'item' => $to];
            }
        }

        return [$set === null || $list === [] ? null : ['join' => $set['join'], 'list' => $list], $lost];
    }

    /**
     * El curso publicado con lo que a esta persona le falta, puesto en cada actividad. Lo que ya terminó no se le cierra.
     *
     * @param  array<string, mixed>  $snapshot
     * @param  array<string, true>  $done
     * @return array<string, mixed>
     */
    public function settle(array $snapshot, string $studentId, string $courseId, array $done): array
    {
        if (! self::matter($snapshot)) {
            return $snapshot;
        }
        $bests = [];
        $titles = $percents = $mine = $names = null;
        $lacks = function (?array $set) use (&$bests, &$titles, &$percents, &$mine, &$names, $snapshot, $studentId, $courseId, $done): ?array {
            if ($set === null) {
                return null;
            }
            $titles ??= array_column(array_filter(array_merge([], ...array_column($snapshot['sections'], 'items')), fn (array $i): bool => ! $i['hidden']), 'title', 'id');
            $missing = [];
            $counted = 0;
            foreach ($set['list'] as $one) {
                // Una actividad que ya no está no puede detener a nadie
                if (isset($one['item']) && ! isset($titles[$one['item']])) {
                    continue;
                }
                $counted++;
                if ($one['kind'] === 'GRADE') {
                    $percents ??= array_column($this->grades->course($studentId, $courseId)['items'], 'percent', 'id');
                }
                if ($one['kind'] === 'GROUP') {
                    $mine ??= Audience::groupsOf($studentId);
                }
                $at = $one['item'] ?? '';
                if ($one['kind'] === 'GRADE' && ! array_key_exists($at, $percents)) {
                    // Las preguntas de una actividad o de un video no están en el libro de notas
                    $bests[$at] ??= $this->runner->best($studentId, [$at]);
                }
                $got = $percents[$at] ?? $bests[$at][$at] ?? null;
                $met = match ($one['kind']) {
                    'DONE' => isset($done[$one['item']]),
                    'GRADE' => $got !== null && ($one['min'] === null || $got >= $one['min']) && ($one['max'] === null || $got <= $one['max']),
                    'FROM' => Carbon::now()->gte(Carbon::parse($one['at'])),
                    default => in_array($one['group'], $mine ?? [], true),
                };
                if (! $met) {
                    if ($one['kind'] === 'GROUP') {
                        $names ??= DB::table('groups')->pluck('name', 'id')->all();
                    }
                    $missing[] = ['kind' => $one['kind'], 'item' => isset($one['item']) ? $titles[$one['item']] : null, 'min' => $one['min'] ?? null, 'max' => $one['max'] ?? null, 'at' => $one['at'] ?? null, 'group' => isset($one['group']) ? $names[$one['group']] ?? null : null];
                }
            }
            $any = $set['join'] === 'ANY';

            return $missing === [] || ($any && count($missing) < $counted) ? null : ['reason' => 'CONDITIONS', 'any' => $any && count($missing) > 1, 'missing' => $missing];
        };
        foreach ($snapshot['sections'] as $i => $section) {
            $whole = $lacks($section['conditions'] ?? null);
            foreach ($section['items'] as $n => $item) {
                $snapshot['sections'][$i]['items'][$n]['unmet'] = isset($done[$item['id']]) ? null : $whole ?? $lacks($item['conditions'] ?? null);
            }
        }

        return $snapshot;
    }

    /** @param array<string, mixed> $snapshot */
    public static function matter(array $snapshot): bool
    {
        foreach ($snapshot['sections'] as $section) {
            if (($section['conditions'] ?? null) !== null || array_filter(array_column($section['items'], 'conditions')) !== []) {
                return true;
            }
        }

        return false;
    }
}
