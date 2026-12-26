<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application;

use App\Modules\Assessment\Application\Contracts\GradedItems;
use App\Modules\Assessment\Domain\Rubric;
use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Questions\Application\Contracts\QuestionCatalog;
use App\Modules\Questions\Application\Contracts\QuizResults;
use App\Shared\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;
use stdClass;

/** La configuración de cuestionarios y tareas. El peso en la nota lo comparten; lo demás es de cada uno. */
final readonly class ItemSettings implements GradedItems
{
    private const float DEFAULT_WEIGHT = 10;

    /** Con qué se subieron las guías de una tarea. */
    private const string GUIDE = 'task_guide';

    public function __construct(private TenantContext $context, private QuestionCatalog $questions, private QuizResults $results, private FileCatalog $files) {}

    public function load(string $courseId, array $ids): array
    {
        if ($ids === []) {
            return [];
        }
        $weights = DB::table('course_activities')->whereIn('id', $ids)->pluck('weight', 'id');
        $chosen = DB::table('assessment_items')->whereIn('assessment_id', $ids)->orderBy('position')->get(['assessment_id', 'question_id', 'points']);
        $usable = $this->questions->usable($courseId, array_values($chosen->pluck('question_id')->unique()->all()));
        $byQuiz = $chosen->groupBy('assessment_id');
        $settings = [];

        foreach (DB::table('assessments')->whereIn('id', $ids)->get() as $q) {
            $settings[$q->id] = [
                'weight' => (float) $weights[$q->id],
                'questions' => $byQuiz->get($q->id)?->map(fn (stdClass $c): ?array => isset($usable[$c->question_id]) ? [...$usable[$c->question_id], 'points' => (float) $c->points] : null)->filter()->values()->all() ?? [],
                'minutes' => $q->duration_minutes, 'attempts' => $q->max_attempts ?? 1, 'policy' => $q->grading_policy, 'shuffle' => $q->shuffle_questions, 'answers' => $q->show_answers,
            ];
        }
        $guides = DB::table('task_files')->whereIn('task_id', $ids)->orderBy('position')->get(['task_id', 'file_id'])->groupBy('task_id');
        $described = $this->files->describe(array_values($guides->flatten(1)->pluck('file_id')->unique()->all()));
        foreach (DB::table('tasks')->whereIn('id', $ids)->selectRaw('*, to_json(allowed_types) as types')->get() as $t) {
            $settings[$t->id] = [
                'weight' => (float) $weights[$t->id],
                'text' => json_decode($t->instructions_json ?? '{}', true)['text'] ?? '', 'due_at' => $t->due_at,
                'late' => $t->accept_late ? ((float) $t->late_penalty_pct_per_day > 0 ? 'PENALTY' : 'YES') : 'NO', 'penalty' => (float) $t->late_penalty_pct_per_day,
                'allow_text' => $t->allow_text, 'allow_file' => $t->allow_file, 'types' => json_decode($t->types, true), 'max_files' => $t->max_files, 'max_mb' => $t->max_file_mb,
                'criteria' => json_decode($t->criteria_json, true), 'by_team' => $t->by_team,
                'files' => $guides->get($t->id)?->map(fn (stdClass $f): ?array => $described[$f->file_id] ?? null)->filter()->values()->all() ?? [],
            ];
        }

        return $settings;
    }

    public function save(string $courseId, string $itemId, string $type, array $data): void
    {
        $type === 'QUIZ' ? $this->saveQuiz($courseId, $itemId, $data) : $this->saveTask($itemId, $data);
    }

    public function moveDue(string $itemId, CarbonImmutable $to): void
    {
        DB::table('tasks')->where('activity_id', $itemId)->update(['due_at' => $to]);
    }

    public function hasWork(array $ids): bool
    {
        return $ids !== [] && ($this->results->hasAttempts($ids)
            || DB::table('task_submissions')->whereIn('activity_id', $ids)->exists()
            || DB::table('gradebook_overrides')->whereIn('activity_id', $ids)->exists());
    }

    public function grading(string $courseId): array
    {
        $course = DB::table('courses')->where('id', $courseId)->sole(['grading_mode', 'pending_as', 'round_final', 'grade_scale_id']);

        return [
            'mode' => $course->grading_mode, 'pending' => $course->pending_as, 'round' => $course->round_final, 'scale_id' => $course->grade_scale_id,
            'groups' => DB::table('grade_groups')->where('course_id', $courseId)->orderBy('position')->get(['id', 'name', 'weight', 'drop_lowest'])
                ->map(fn (stdClass $g): array => ['id' => $g->id, 'name' => $g->name, 'weight' => (float) $g->weight, 'drop_lowest' => $g->drop_lowest])->all(),
            'items' => (object) Gradebook::graded(DB::table('course_activities')->where('course_id', $courseId)->whereNotNull('section_id'))->get(['id', 'weight', 'grade_group_id', 'is_substitute', 'replaces_activity_id'])
                ->mapWithKeys(fn (stdClass $i): array => [$i->id => ['weight' => (float) $i->weight, 'group' => $i->grade_group_id, 'substitute' => $i->is_substitute, 'replaces' => $i->replaces_activity_id]])->all(),
        ];
    }

    public function copyGrading(string $fromCourse, string $toCourse, array $items): void
    {
        $groups = [];
        foreach (DB::table('grade_groups')->where('course_id', $fromCourse)->get() as $g) {
            $groups[$g->id] = (string) Str::uuid7();
            DB::table('grade_groups')->insert([...(array) $g, 'id' => $groups[$g->id], 'course_id' => $toCourse]);
        }
        foreach (DB::table('course_activities')->whereIn('id', array_keys($items))->get(['id', 'weight', 'grade_group_id', 'is_substitute', 'replaces_activity_id']) as $a) {
            DB::table('course_activities')->where('id', $items[$a->id])->update(['weight' => $a->weight, 'grade_group_id' => $groups[$a->grade_group_id] ?? null,
                'is_substitute' => $a->is_substitute, 'replaces_activity_id' => $items[$a->replaces_activity_id] ?? null]);
        }
    }

    public function copyGroups(array $items): void
    {
        foreach (DB::table('course_activities')->whereIn('id', array_keys($items))->whereNotNull('grade_group_id')->pluck('grade_group_id', 'id') as $id => $group) {
            DB::table('course_activities')->where('id', $items[$id])->update(['grade_group_id' => $group]);
        }
    }

    /** @param array<string, mixed> $data */
    private function saveQuiz(string $courseId, string $itemId, array $data): void
    {
        $clean = self::validate($data, [
            // Desde el calendario nace sin preguntas; no se publica hasta que las tenga
            'questions' => [($data['later'] ?? false) === true ? 'present' : 'required', 'array', 'max:100'],
            'questions.*.id' => ['required', 'uuid', 'distinct'],
            'questions.*.points' => ['required', 'decimal:0,2', 'between:0.25,100'],
            'minutes' => ['nullable', 'integer', 'between:1,600'],
            'attempts' => ['required', 'integer', 'between:1,10'],
            'policy' => ['required', 'in:BEST,AVERAGE,LAST,FIRST'],
            'shuffle' => ['boolean'],
            'answers' => ['required', 'in:END,CLOSE,NEVER'],
        ], [
            'questions.required' => 'Elige al menos una pregunta.',
            'questions.max' => 'Un cuestionario lleva hasta 100 preguntas.',
            'questions.*.points.*' => 'De 0.25 a 100 puntos.',
            'minutes.*' => 'De 1 a 600 minutos, o vacío para no poner límite.',
            'attempts.*' => 'De 1 a 10 intentos.',
        ]);
        /** @var list<array{id: string, points: int|float|string}> $questions */
        $questions = array_values($clean['questions']);
        $ids = array_column($questions, 'id');
        $problem = $this->results->unusable($courseId, ...$ids);
        if ($problem !== null) {
            throw ValidationException::withMessages(['graded.questions' => $problem['message']]);
        }

        $tenant = $this->context->tenantId();
        DB::table('assessments')->upsert([
            'id' => $itemId, 'tenant_id' => $tenant, 'course_activity_id' => $itemId, 'title' => DB::table('course_activities')->where('id', $itemId)->value('title'), 'mode' => 'QUIZ', 'status' => 'PUBLISHED',
            'duration_minutes' => $clean['minutes'] ?? null, 'max_attempts' => $clean['attempts'], 'grading_policy' => $clean['policy'],
            'shuffle_questions' => (bool) ($clean['shuffle'] ?? true), 'show_answers' => $clean['answers'], 'created_by' => $this->context->userId(),
        ], ['tenant_id', 'id'], ['title', 'duration_minutes', 'max_attempts', 'grading_policy', 'shuffle_questions', 'show_answers']);
        DB::table('assessment_items')->where('assessment_id', $itemId)->delete();
        DB::table('assessment_items')->insert(array_map(fn (array $q, int $i): array => [
            'tenant_id' => $tenant, 'assessment_id' => $itemId, 'position' => $i + 1, 'question_id' => $q['id'], 'points' => $q['points'],
        ], $questions, array_keys($questions)));
        $this->questions->bring($courseId, $ids);
        $this->saveWeight($itemId, $clean);
    }

    /** @param array<string, mixed> $data */
    private function saveTask(string $itemId, array $data): void
    {
        $clean = self::validate($data, [
            'text' => [($data['later'] ?? false) === true ? 'nullable' : 'required', 'string', 'max:20000'],
            'due_at' => ['nullable', 'date'],
            'late' => ['required', 'in:NO,YES,PENALTY'],
            'penalty' => ['required_if:late,PENALTY', 'nullable', 'decimal:0,2', 'between:0,100'],
            'allow_text' => ['required', 'boolean'],
            'allow_file' => ['required', 'boolean'],
            'types' => ['required_if:allow_file,true', 'array'],
            'types.*' => ['in:PDF,IMAGE,WORD,EXCEL,ZIP'],
            'max_files' => ['required', 'integer', 'between:1,20'],
            'max_mb' => ['required', 'integer', 'between:1,25'],
            'criteria' => ['array'],
            'by_team' => ['boolean'],
            'files' => ['array', 'max:10'],
            'files.*.id' => ['required', 'uuid', 'distinct'],
        ], [
            'text.*' => 'Escribe qué tiene que hacer el alumno.',
            'due_at.*' => 'Elige una fecha y hora.',
            'penalty.*' => 'De 1 a 100 % por día.',
            'types.*' => 'Elige al menos un tipo de archivo.',
            'max_files.*' => 'De 1 a 20 archivos.',
            'max_mb.*' => 'De 1 a 25 MB.',
            'files.*' => 'Hasta 10 guías.',
        ]);
        if (! $clean['allow_text'] && ! $clean['allow_file']) {
            throw ValidationException::withMessages(['graded.allow_file' => 'Elige al menos una forma de entregar.']);
        }
        if ($clean['late'] === 'PENALTY' && (float) $clean['penalty'] <= 0) {
            throw ValidationException::withMessages(['graded.penalty' => 'De 1 a 100 % por día.']);
        }
        try {
            $criteria = Rubric::clean($data['criteria'] ?? []);
        } catch (InvalidArgumentException $e) {
            throw ValidationException::withMessages(['graded.criteria' => $e->getMessage()]);
        }
        /** @var list<string> $guides */
        $guides = array_column($clean['files'] ?? [], 'id');
        $known = $this->files->describe($guides, self::GUIDE);
        if (array_filter($guides, fn (string $id): bool => ! isset($known[$id]) || $known[$id]['status'] === 'INFECTED') !== []) {
            throw ValidationException::withMessages(['graded.files' => 'Una de las guías no sirve aquí. Quítala y súbela de nuevo.']);
        }

        $tenant = $this->context->tenantId();
        DB::table('tasks')->upsert([
            'id' => $itemId, 'tenant_id' => $tenant, 'activity_id' => $itemId,
            'instructions_json' => json_encode(['text' => trim($clean['text'] ?? '')], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
            'due_at' => isset($clean['due_at']) ? Carbon::parse($clean['due_at']) : null, 'accept_late' => $clean['late'] !== 'NO', 'late_penalty_pct_per_day' => $clean['late'] === 'PENALTY' ? $clean['penalty'] : 0,
            'allow_text' => $clean['allow_text'], 'allow_file' => $clean['allow_file'], 'allowed_types' => '{'.implode(',', ($clean['types'] ?? []) ?: ['PDF', 'IMAGE']).'}',
            'max_files' => $clean['max_files'], 'max_file_mb' => $clean['max_mb'],
            'criteria_json' => json_encode($criteria, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE), 'by_team' => (bool) ($clean['by_team'] ?? false),
        ], ['tenant_id', 'id'], ['instructions_json', 'due_at', 'accept_late', 'late_penalty_pct_per_day', 'allow_text', 'allow_file', 'allowed_types', 'max_files', 'max_file_mb', 'criteria_json', 'by_team']);
        DB::table('task_files')->where('task_id', $itemId)->delete();
        DB::table('task_files')->insert(array_map(fn (string $id, int $i): array => ['tenant_id' => $tenant, 'task_id' => $itemId, 'file_id' => $id, 'position' => $i + 1], $guides, array_keys($guides)));
        $this->saveWeight($itemId, $clean);
    }

    /** @param array<string, mixed> $clean */
    private function saveWeight(string $itemId, array $clean): void
    {
        DB::table('course_activities')->where('id', $itemId)->update(['weight' => $clean['weight'] ?? self::DEFAULT_WEIGHT]);
    }

    /**
     * @param  array<string, mixed>  $data
     * @param  array<string, mixed>  $rules
     * @param  array<string, string>  $messages
     * @return array<string, mixed>
     */
    private static function validate(array $data, array $rules, array $messages): array
    {
        $validator = validator($data, [...$rules, 'weight' => ['nullable', 'decimal:0,2', 'between:0,1000']], [...$messages, 'weight.*' => 'Un número de 0 a 1000.']);
        if ($validator->fails()) {
            // El formulario del curso los muestra junto a los demás
            throw ValidationException::withMessages(collect($validator->errors()->messages())->mapWithKeys(fn (array $m, string $field): array => ["graded.$field" => $m])->all());
        }

        /** @var array<string, mixed> */
        return $validator->validated();
    }
}
