<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application;

use App\Modules\Assessment\Application\Contracts\GradedItems;
use App\Modules\Assessment\Domain\Rubric;
use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Questions\Application\Contracts\QuestionCatalog;
use App\Modules\Questions\Application\Contracts\QuestionStyles;
use App\Modules\Questions\Application\Contracts\QuizResults;
use App\Shared\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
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

    /** Los exámenes que se guardaron antes de tener estas opciones siguen igual. */
    private const array RULES = ['behaviour' => 'DEFERRED', 'per_page' => 1, 'sequential' => false, 'expired' => 'SUBMIT', 'grace' => null, 'delay' => 0, 'wrong_penalty' => 0, 'partial' => true, 'bands' => [], 'picks' => [], 'layout' => 'AUTO', 'style' => 'PLAIN', 'question_seconds' => null];

    public function __construct(private TenantContext $context, private QuestionCatalog $questions, private QuizResults $results, private FileCatalog $files, private QuestionStyles $styles) {}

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

        $access = $this->context->elevate(fn (): Collection => DB::table('assessment_access')->whereIn('assessment_id', $ids)
            ->selectRaw('assessment_id, code_hash is not null as has_code, to_json(networks) as networks, max_exits')->get()->keyBy('assessment_id'));
        foreach (DB::table('assessments')->whereIn('id', $ids)->get() as $q) {
            $door = $access->get($q->id);
            $settings[$q->id] = [
                'weight' => (float) $weights[$q->id],
                'questions' => $byQuiz->get($q->id)?->map(fn (stdClass $c): ?array => isset($usable[$c->question_id]) ? [...$usable[$c->question_id], 'points' => (float) $c->points] : null)->filter()->values()->all() ?? [],
                'minutes' => $q->duration_minutes, 'attempts' => $q->max_attempts ?? 1, 'policy' => $q->grading_policy, 'shuffle' => $q->shuffle_questions, 'answers' => $q->show_answers,
                'behaviour' => $q->behaviour, 'per_page' => $q->questions_per_page, 'sequential' => $q->navigation === 'SEQUENTIAL', 'expired' => $q->on_time_expired, 'grace' => $q->grace_minutes, 'delay' => $q->delay_after_first_min,
                'wrong_penalty' => (float) $q->wrong_penalty_pct, 'partial' => $q->partial_credit, 'bands' => json_decode($q->feedback_bands_json, true), 'picks' => json_decode($q->selection_json ?? '[]', true),
                'layout' => $q->layout, 'style' => $q->style, 'question_seconds' => $q->question_seconds,
                'has_code' => $door->has_code ?? false, 'networks' => json_decode($door->networks ?? '[]', true), 'max_exits' => $door?->max_exits,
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

    public function problem(string $courseId, array $settings, ?string $opensAt, ?string $closesAt): ?string
    {
        if ($closesAt !== null && $opensAt !== null) {
            $window = Carbon::parse($opensAt)->diffInMinutes(Carbon::parse($closesAt), false);
            if ($window <= 0) {
                return 'cierra antes de abrir. Cambia sus fechas.';
            }
            if (($settings['minutes'] ?? 0) > $window) {
                return "dura {$settings['minutes']} minutos y solo está abierto ".(int) $window.'. Amplía el cierre o baja la duración.';
            }
        }

        return $this->results->shortage($courseId, $settings['picks'] ?? [], array_column($settings['questions'] ?? [], 'id'), games: ($settings['behaviour'] ?? '') === 'IMMEDIATE');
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
        $course = DB::table('courses')->where('id', $courseId)->sole(['grading_mode', 'pending_as', 'round_final', 'grade_scale_id', 'attendance_grading']);

        return [
            'mode' => $course->grading_mode, 'pending' => $course->pending_as, 'round' => $course->round_final, 'scale_id' => $course->grade_scale_id,
            'groups' => DB::table('grade_groups')->where('course_id', $courseId)->orderBy('position')->get(['id', 'name', 'weight', 'drop_lowest'])
                ->map(fn (stdClass $g): array => ['id' => $g->id, 'name' => $g->name, 'weight' => (float) $g->weight, 'drop_lowest' => $g->drop_lowest])->all(),
            'items' => (object) Gradebook::graded(DB::table('course_activities')->where('course_id', $courseId)->whereNotNull('section_id'))->get(['id', 'weight', 'grade_group_id', 'is_substitute', 'replaces_activity_id'])
                ->mapWithKeys(fn (stdClass $i): array => [$i->id => ['weight' => (float) $i->weight, 'group' => $i->grade_group_id, 'substitute' => $i->is_substitute, 'replaces' => $i->replaces_activity_id]])->all(),
            // Apagada no se escribe: la foto de un curso que no la usa queda como siempre
            ...($course->attendance_grading === null ? [] : ['attendance' => json_decode($course->attendance_grading, true, flags: JSON_THROW_ON_ERROR)]),
        ];
    }

    public function copyGrading(string $fromCourse, string $toCourse, array $items): void
    {
        $groups = [];
        foreach (DB::table('grade_groups')->where('course_id', $fromCourse)->get() as $g) {
            $groups[$g->id] = (string) Str::uuid7();
            DB::table('grade_groups')->insert([...(array) $g, 'id' => $groups[$g->id], 'course_id' => $toCourse]);
        }
        // La fila del curso se copió entera, y su asistencia apunta al grupo del original
        $attendance = json_decode((string) DB::table('courses')->where('id', $fromCourse)->value('attendance_grading'), true);
        if (is_array($attendance) && ($attendance['group'] ?? null) !== null) {
            DB::table('courses')->where('id', $toCourse)->update(['attendance_grading' => json_encode([...$attendance, 'group' => $groups[$attendance['group']] ?? null], JSON_THROW_ON_ERROR)]);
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
        $picked = ($data['picks'] ?? []) !== [];
        $clean = self::validate([...self::RULES, ...$data], [
            // Desde el calendario nace sin preguntas; no se publica hasta que las tenga
            'questions' => [($data['later'] ?? false) === true || $picked ? 'present' : 'required', 'array', 'max:100'],
            'questions.*.id' => ['required', 'uuid', 'distinct'],
            'questions.*.points' => ['required', 'decimal:0,2', 'between:0.25,100'],
            'minutes' => ['nullable', 'integer', 'between:1,600'],
            'attempts' => ['required', 'integer', 'between:1,10'],
            'policy' => ['required', 'in:BEST,AVERAGE,LAST,FIRST'],
            'shuffle' => ['boolean'],
            'answers' => ['required', 'in:END,CLOSE,NEVER'],
            'behaviour' => ['required', 'in:DEFERRED,IMMEDIATE,INTERACTIVE'],
            'per_page' => ['required', 'integer', 'between:0,50'],
            'sequential' => ['boolean'],
            'layout' => ['required', 'in:AUTO,TILES,GRID,LIST'],
            'style' => ['required', 'string'],
            'question_seconds' => ['nullable', 'integer', 'between:5,3600'],
            'expired' => ['required', 'in:SUBMIT,GRACE,DISCARD'],
            'grace' => ['required_if:expired,GRACE', 'nullable', 'integer', 'between:1,60'],
            'delay' => ['required', 'integer', 'between:0,10080'],
            'wrong_penalty' => ['required', 'decimal:0,2', 'between:0,100'],
            'partial' => ['boolean'],
            'bands' => ['array', 'max:8'],
            'bands.*.from' => ['required', 'integer', 'between:0,100', 'distinct'],
            'bands.*.text' => ['required', 'string', 'max:4000'],
            'picks' => ['array', 'max:30'],
            'picks.*.topic' => ['required', 'uuid'],
            'picks.*.subs' => ['boolean'],
            'picks.*.level' => ['nullable', 'integer', 'between:1,5'],
            'picks.*.count' => ['required', 'integer', 'between:1,100'],
            'picks.*.points' => ['required', 'decimal:0,2', 'between:0.25,100'],
            'code' => ['nullable', 'string', 'min:4', 'max:40'],
            'has_code' => ['boolean'],
            'access_from' => ['nullable', 'uuid'],
            'networks' => ['array', 'max:20'],
            'networks.*' => ['nullable', 'string', 'max:50'],
            'max_exits' => ['nullable', 'integer', 'between:1,20'],
        ], [
            'questions.required' => 'Elige al menos una pregunta.',
            'questions.max' => 'Un cuestionario lleva hasta 100 preguntas.',
            'questions.*.points.*' => 'De 0.25 a 100 puntos.',
            'minutes.*' => 'De 1 a 600 minutos, o vacío para no poner límite.',
            'attempts.*' => 'De 1 a 10 intentos.',
            'per_page.*' => 'De 1 a 50, o 0 para todas juntas.',
            'layout.*' => 'Elige cómo se ven las opciones.',
            'style.*' => 'Elige un estilo.',
            'question_seconds.*' => 'De 5 a 3600 segundos, o vacío para no poner límite.',
            'grace.*' => 'De 1 a 60 minutos.',
            'delay.*' => 'De 0 a 10 080 minutos (7 días).',
            'wrong_penalty.*' => 'De 0 a 100 %.',
            'bands.*.from.*' => 'De 0 a 100 %, sin repetir.',
            'bands.*.text.max' => 'El mensaje admite hasta 4000 letras.',
            'bands.*.text.*' => 'Escribe el mensaje.',
            'bands.max' => 'Hasta 8 mensajes.',
            'picks.*.topic.*' => 'Elige una categoría.',
            'picks.*.count.*' => 'De 1 a 100 preguntas.',
            'picks.*.points.*' => 'De 0.25 a 100 puntos.',
            'picks.max' => 'Hasta 30 pedidos al azar.',
            'code.*' => 'La clave lleva de 4 a 40 letras o números.',
            'networks.max' => 'Hasta 20 redes.',
            'max_exits.*' => 'De 1 a 20 salidas, o vacío para solo registrarlas.',
        ]);
        foreach (array_values($clean['bands']) as $i => $band) {
            $problem = $this->questions->textProblem($band['text']);
            if ($problem !== null) {
                throw ValidationException::withMessages(["graded.bands.$i.text" => $problem]);
            }
        }
        /** @var list<array{topic: string, subs?: bool, level?: int|string|null, count: int|string, points: int|float|string}> $picks */
        $picks = array_values($clean['picks']);
        $picks = array_map(fn (array $p): array => ['topic' => $p['topic'], ...(($p['subs'] ?? true) ? [] : ['subs' => false]), 'level' => ($p['level'] ?? null) === null ? null : (int) $p['level'], 'count' => (int) $p['count'], 'points' => (float) $p['points']], $picks);
        $topics = $picks === [] ? [] : array_column($this->results->topics($courseId, games: $clean['behaviour'] === 'IMMEDIATE'), 'id');
        foreach ($picks as $i => $pick) {
            if (! in_array($pick['topic'], $topics, true)) {
                throw ValidationException::withMessages(["graded.picks.$i.topic" => 'Esa categoría ya no tiene preguntas publicadas. Elige otra.']);
            }
        }
        if (count($clean['questions']) + array_sum(array_column($picks, 'count')) > 100) {
            throw ValidationException::withMessages(['graded.questions' => 'Un cuestionario lleva hasta 100 preguntas, contando las que salen al azar.']);
        }
        if ($clean['expired'] !== 'SUBMIT' && ($clean['minutes'] ?? null) === null) {
            throw ValidationException::withMessages(['graded.minutes' => 'Pon cuánto dura: lo que elegiste pasa al acabarse el tiempo.']);
        }
        $clean['style'] = $this->styles->settle($clean['style'], 'graded.style');
        $networks = $this->networks(array_values($clean['networks'] ?? []));
        /** @var list<array{id: string, points: int|float|string}> $questions */
        $questions = array_values($clean['questions']);
        $ids = array_column($questions, 'id');
        $problem = $this->results->unusable($courseId, $ids, games: $clean['behaviour'] === 'IMMEDIATE');
        if ($problem !== null) {
            throw ValidationException::withMessages(['graded.questions' => $problem['message']]);
        }

        $tenant = $this->context->tenantId();
        $rules = [
            'behaviour' => $clean['behaviour'], 'questions_per_page' => $clean['per_page'], 'navigation' => $clean['sequential'] ? 'SEQUENTIAL' : 'FREE', 'on_time_expired' => $clean['expired'],
            'grace_minutes' => $clean['expired'] === 'GRACE' ? $clean['grace'] : null, 'delay_after_first_min' => $clean['delay'], 'delay_after_later_min' => $clean['delay'], 'wrong_penalty_pct' => $clean['wrong_penalty'],
            'partial_credit' => (bool) $clean['partial'], 'feedback_bands_json' => json_encode(array_map(fn (array $b): array => ['from' => (int) $b['from'], 'text' => trim($b['text'])], array_values($clean['bands'])), JSON_THROW_ON_ERROR),
            'layout' => $clean['layout'], 'style' => $clean['style'],
            // Con varias a la vista, o si puede volver, no hay una pregunta a la que contarle el tiempo
            'question_seconds' => $clean['sequential'] && (int) $clean['per_page'] === 1 ? $clean['question_seconds'] ?? null : null,
            'selection_json' => $picks === [] ? null : json_encode($picks, JSON_THROW_ON_ERROR),
        ];
        DB::table('assessments')->upsert([
            'id' => $itemId, 'tenant_id' => $tenant, 'course_activity_id' => $itemId, 'title' => DB::table('course_activities')->where('id', $itemId)->value('title'), 'mode' => 'QUIZ', 'status' => 'PUBLISHED',
            'duration_minutes' => $clean['minutes'] ?? null, 'max_attempts' => $clean['attempts'], 'grading_policy' => $clean['policy'],
            'shuffle_questions' => (bool) ($clean['shuffle'] ?? true), 'show_answers' => $clean['answers'], 'created_by' => $this->context->userId(),
            ...$rules,
        ], ['tenant_id', 'id'], ['title', 'duration_minutes', 'max_attempts', 'grading_policy', 'shuffle_questions', 'show_answers', ...array_keys($rules)]);
        $this->saveAccess($itemId, $clean, $networks);
        DB::table('assessment_items')->where('assessment_id', $itemId)->delete();
        DB::table('assessment_items')->insert(array_map(fn (array $q, int $i): array => [
            'tenant_id' => $tenant, 'assessment_id' => $itemId, 'position' => $i + 1, 'question_id' => $q['id'], 'points' => $q['points'],
        ], $questions, array_keys($questions)));
        $this->questions->bring($courseId, $ids);
        $this->saveWeight($itemId, $clean);
    }

    /**
     * Quien manda una clave la cambia; sin mandarla, queda la que había.
     *
     * @param  array<string, mixed>  $clean
     * @param  list<string>  $networks
     */
    private function saveAccess(string $itemId, array $clean, array $networks): void
    {
        $code = trim((string) ($clean['code'] ?? ''));
        $keeps = (bool) ($clean['has_code'] ?? false);
        $this->context->elevate(function () use ($itemId, $clean, $networks, $code, $keeps): void {
            $hash = match (true) {
                ! $keeps => null,
                $code !== '' => $this->results->hashCode($code),
                default => DB::table('assessment_access')->where('assessment_id', $itemId)->value('code_hash') ?? DB::table('assessment_access')->where('assessment_id', $clean['access_from'] ?? null)->value('code_hash'),
            };
            if ($keeps && $hash === null) {
                throw ValidationException::withMessages(['graded.code' => 'Escribe la clave: de 4 a 40 letras o números.']);
            }
            DB::statement('insert into assessment_access (tenant_id, assessment_id, code_hash, networks, max_exits) values (?, ?, ?, ?::cidr[], ?)
                on conflict (tenant_id, assessment_id) do update set code_hash = excluded.code_hash, networks = excluded.networks, max_exits = excluded.max_exits',
                [$this->context->tenantId(), $itemId, $hash, '{'.implode(',', $networks).'}', $clean['max_exits'] ?? null]);
        });
    }

    /**
     * «192.168.1.20/24» se guarda como su red, «192.168.1.0/24»; una sola dirección vale por ella misma.
     *
     * @param  list<string|null>  $raw
     * @return list<string>
     */
    private function networks(array $raw): array
    {
        $networks = [];
        foreach ($raw as $i => $text) {
            $text = trim((string) $text);
            if ($text === '') {
                continue;
            }
            $parts = explode('/', $text, 2);
            $ip = $parts[0];
            $bits = $parts[1] ?? null;
            $max = str_contains($ip, ':') ? 128 : 32;
            // Con /0 entraría cualquiera, y parecería protegido
            if (filter_var($ip, FILTER_VALIDATE_IP) === false || ($bits !== null && (! ctype_digit($bits) || (int) $bits < 1 || (int) $bits > $max))) {
                throw ValidationException::withMessages(["graded.networks.$i" => 'Escríbela así: 192.168.1.0/24, o una sola dirección.']);
            }
            $networks[] = (string) DB::scalar('select network(?::inet)::text', [$ip.'/'.($bits ?? $max)]);
        }

        return array_values(array_unique($networks));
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
