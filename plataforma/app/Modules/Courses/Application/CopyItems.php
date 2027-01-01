<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Domain\ItemType;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** Un elemento del borrador, copiado en otra sección: lo que armó el docente, nunca lo que hicieron los alumnos. */
final readonly class CopyItems
{
    public function __construct(private CourseDraft $draft) {}

    /**
     * Queda al final de la sección. La condición «después de» va aparte, cuando ya están todos.
     *
     * @param  array<string, mixed>  $item  como lo da CourseDraft
     * @param  array{questions: array<string, string>, topics: array<string, string>}  $map  la copia de cada pregunta y de cada tema
     * @param  int  $days  cuántos días se corren sus fechas
     * @param  bool  $ahead  las fechas que ya pasaron se quitan
     */
    public function copy(array $item, string $course, string $section, array $map, int $days = 0, bool $ahead = false, ?string $title = null): string
    {
        $moment = function (?string $at) use ($days, $ahead): ?string {
            $moved = $at === null ? null : Carbon::parse($at)->addDays($days)->utc();

            return $moved === null || ($ahead && $moved->isPast()) ? null : $moved->toIso8601String();
        };
        $question = fn (string $id): string => $map['questions'][$id] ?? $id;
        $graded = $item['graded'];
        $shared = $item['shared'];
        if (isset($graded['questions'])) {
            $graded['questions'] = array_map(fn (array $q): array => [...$q, 'id' => $question($q['id'])], $graded['questions']);
        }
        if (isset($graded['picks'])) {
            $graded['picks'] = array_map(fn (array $p): array => [...$p, 'topic' => $map['topics'][$p['topic']] ?? $p['topic']], $graded['picks']);
            // La clave no se puede leer para copiarla: se lleva tal como está guardada
            $graded['access_from'] = $item['id'];
        }
        if (isset($graded['due_at'])) {
            $graded['due_at'] = $moment($graded['due_at']);
        }
        if (isset($shared['starts_at'])) {
            $shared['starts_at'] = Carbon::parse($shared['starts_at'])->addDays($days)->utc()->toIso8601String();
            // La grabación es de la clase que ya se dio
            $shared['recording_url'] = $days === 0 && ! $ahead ? $shared['recording_url'] : null;
        }
        if (isset($shared['pauses'])) {
            $shared['pauses'] = array_map(fn (array $p): array => [...$p, 'question_id' => ($p['question_id'] ?? null) === null ? null : $question($p['question_id'])], $shared['pauses']);
        }
        if ($item['type'] === ItemType::Game->value && isset($shared['questions'])) {
            $shared['questions'] = array_map(fn (array $q): array => ['id' => $question($q['id'])], $shared['questions']);
        }
        $practice = $item['practice'];
        try {
            return $this->draft->saveItem($course, null, [
                'type' => $item['type'], 'section_id' => $section, 'title' => $title ?? $item['title'], 'text' => $item['text'], 'show' => $item['show'], 'certificate_id' => $item['certificate_id'] ?? null, 'layout' => $item['layout'] ?? null, 'style' => $item['style'] ?? null, 'download' => $item['download'], 'url' => $item['url'], 'preview' => $item['preview'] ?? null,
                'file_id' => $item['file']['id'] ?? null, 'file_ids' => array_column($item['files'], 'id'), 'pages' => $item['pages'], 'slides' => $item['slides'],
                'question_ids' => array_map($question, array_column($item['questions'], 'id')),
                'topic_id' => $practice === null ? null : ($map['topics'][$practice['topic_id']] ?? $practice['topic_id']), 'level' => $practice['level'] ?? null,
                'graded' => $graded, 'shared' => $shared, 'scorm' => $item['scorm'], 'external' => $item['external'],
                // Las secciones son de cada curso
                'rule' => [...$item['rule'], 'groups' => $this->groups($course, $item['rule']['groups']), 'visible' => $item['rule']['visible'] && ($item['rule']['groups'] === null || $this->groups($course, $item['rule']['groups']) !== null), 'after' => null, 'conditions' => null, 'opens_at' => $moment($item['rule']['opens_at']), 'closes_at' => $moment($item['rule']['closes_at'])],
            ]);
        } catch (ValidationException $e) {
            throw ValidationException::withMessages(['copy' => "No se pudo copiar «{$item['title']}»: ".collect($e->errors())->flatten()->first().' Corrígelo en el original y vuelve a intentar.']);
        }
    }

    /**
     * Las que también están en el curso de destino.
     *
     * @param  list<string>|null  $groups
     * @return list<string>|null
     */
    private function groups(string $course, ?array $groups): ?array
    {
        /** @var list<string> $here */
        $here = $groups === null ? [] : DB::table('course_groups')->where('course_id', $course)->whereIn('group_id', $groups)->pluck('group_id')->all();

        return $here === [] ? null : $here;
    }

    /**
     * Las condiciones de cada original, puestas en su copia. Si pedían ser de una sección que allá no está, la copia queda oculta: no se le abre a cualquiera.
     *
     * @param  array<string, array<string, mixed>|null>  $sets  de cada copia, las del original
     * @param  callable(string): ?string  $of  la copia de cada actividad
     */
    public function access(string $course, array $sets, callable $of): void
    {
        $sets = array_filter($sets);
        /** @var list<string> $groups */
        $groups = $sets === [] ? [] : DB::table('course_groups')->where('course_id', $course)->pluck('group_id')->all();
        foreach ($sets as $copy => $set) {
            /** @var array{join: string, list: list<array{kind: string, item?: string, min?: int|null, max?: int|null, at?: string, group?: string}>} $set */
            [$own, $lost] = Conditions::carried($set, $of, $groups);
            DB::table('course_item_rules')->whereRaw('coalesce(resource_id, activity_id) = ?', [$copy])->update(['conditions_json' => Conditions::encode($own), ...($lost ? ['is_hidden' => true] : [])]);
        }
    }

    /** Lo mismo, para un módulo entero. */
    public function sectionAccess(string $course, string $copy, mixed $set, callable $of): void
    {
        if (! is_array($set)) {
            return;
        }
        /** @var array{join: string, list: list<array{kind: string, item?: string, min?: int|null, max?: int|null, at?: string, group?: string}>} $set */
        /** @var list<string> $groups */
        $groups = DB::table('course_groups')->where('course_id', $course)->pluck('group_id')->all();
        [$own, $lost] = Conditions::carried($set, $of, $groups);
        DB::table('course_sections')->where('id', $copy)->update(['conditions_json' => Conditions::encode($own), ...($lost ? ['is_hidden' => true] : [])]);
    }

    /**
     * Lo que se abre después de otra cosa.
     *
     * @param  array<string, string>  $after  de cada elemento, el que espera
     */
    public function conditions(array $after): void
    {
        if ($after === []) {
            return;
        }
        $rules = DB::table('course_item_rules')->whereRaw('coalesce(resource_id, activity_id) = any(?::uuid[])', ['{'.implode(',', [...array_keys($after), ...array_values($after)]).'}'])
            ->selectRaw('id, tenant_id, coalesce(resource_id, activity_id) as item_id')->get()->keyBy('item_id');
        foreach ($after as $item => $required) {
            $rule = $rules[$item];
            DB::table('course_item_prerequisites')->insert(['tenant_id' => $rule->tenant_id, 'rule_id' => $rule->id, 'required_rule_id' => $rules[$required]->id]);
        }
    }
}
