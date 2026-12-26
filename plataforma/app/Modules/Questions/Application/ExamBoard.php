<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Questions\Domain\Events\ExamExcepted;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Un examen publicado, para su docente: cómo va cada persona ahora mismo, sus excepciones, la bitácora y el análisis. */
final readonly class ExamBoard
{
    /** Con menos respuestas, un porcentaje engaña. */
    private const int ENOUGH = 10;

    public function __construct(private TenantContext $context, private CourseDirectory $courses, private StudentDirectory $students, private AuditTrail $audit, private RunQuiz $quiz, private ExamAccess $access) {}

    /** @return array<string, mixed> */
    public function show(string $courseId, string $itemId): array
    {
        $item = $this->exam($courseId, $itemId);
        $ids = $this->courses->students($courseId);
        $people = $this->students->describe($ids);

        return $this->context->elevate(function () use ($item, $itemId, $ids, $people): array {
            $config = $item['content'];
            $access = $this->access->of($itemId);
            $attempts = DB::table('submissions')->where('course_item_id', $itemId)->where('mode', 'QUIZ')->whereIn('user_id', $ids)->orderBy('attempt_number')
                ->get(['id', 'user_id', 'attempt_number', 'status', 'end_reason', 'grade_percent', 'expires_at', 'grace_until', 'finished_at']);
            $last = $attempts->keyBy('user_id');
            $answered = DB::table('submission_items')->whereIn('submission_id', $last->pluck('id')->all())->groupBy('submission_id')
                ->selectRaw('submission_id, count(*) as total, count(*) filter (where draft_json is not null or answered_at is not null) as answered')->get()->keyBy('submission_id');
            $events = DB::table('exam_events')->whereIn('submission_id', $last->pluck('id')->all())->groupBy('submission_id')
                ->selectRaw("submission_id, count(*) filter (where kind = 'LEFT') as exits, count(*) filter (where kind = 'OFFLINE') as cuts")->get()->keyBy('submission_id');
            $exceptions = DB::table('assessment_exceptions')->where('assessment_id', $itemId)->get()->keyBy('student_id');
            $rows = array_map(function (string $id) use ($people, $attempts, $last, $answered, $events, $exceptions): array {
                $own = $exceptions->get($id);
                $now = $last->get($id);

                return [
                    'id' => $id, 'name' => trim(($people[$id]['last_name'] ?? '').', '.($people[$id]['first_name'] ?? ''), ', '), 'attempts' => $attempts->where('user_id', $id)->count(),
                    'exception' => $own === null ? null : ['extra_percent' => $own->extra_percent, 'extra_attempts' => $own->extra_attempts, 'closes_at' => $own->closes_at, 'reason' => $own->reason],
                    'last' => $now === null ? null : [
                        'id' => $now->id, 'number' => $now->attempt_number, 'status' => $now->status, 'reason' => $now->end_reason, 'finished_at' => $now->finished_at,
                        'percent' => $now->grade_percent === null ? null : (float) $now->grade_percent,
                        'answered' => (int) ($answered->get($now->id)->answered ?? 0), 'total' => (int) ($answered->get($now->id)->total ?? 0),
                        'seconds_left' => $now->status === 'IN_PROGRESS' && $now->expires_at !== null ? self::left($now) : null,
                        'exits' => (int) ($events->get($now->id)->exits ?? 0), 'cuts' => (int) ($events->get($now->id)->cuts ?? 0),
                    ],
                ];
            }, $ids);
            usort($rows, fn (array $a, array $b): int => mb_strtolower($a['name']) <=> mb_strtolower($b['name']));

            return ['opens_at' => $item['opens_at'], 'closes_at' => $item['closes_at'], 'minutes' => $config['minutes'] ?? null, 'attempts' => $config['attempts'],
                'has_code' => $access['code'] !== null, 'max_exits' => $access['max_exits'], 'students' => $rows];
        });
    }

    /**
     * Más tiempo, otro intento u otra fecha. Sin nada, vuelve a lo de todos. A quien ya está rindiendo le corre desde ahora mismo.
     *
     * @param  list<string>  $studentIds
     */
    public function except(string $courseId, string $itemId, array $studentIds, int $percent, int $attempts, ?string $closesAt, ?string $reason): void
    {
        $item = $this->exam($courseId, $itemId);
        if (array_diff($studentIds, $this->courses->students($courseId)) !== []) {
            throw ValidationException::withMessages(['student_ids' => 'Una de esas personas ya no está en el curso. Recarga la página.']);
        }
        if ($closesAt !== null && ($item['closes_at'] === null || Carbon::parse($closesAt)->lte(Carbon::parse($item['closes_at'])) || Carbon::parse($closesAt)->isPast())) {
            throw ValidationException::withMessages(['closes_at' => $item['closes_at'] === null ? 'Este examen no tiene fecha de cierre: no hace falta otra.' : 'Elige una fecha futura, después del cierre de todos.']);
        }
        if ($percent > 0 && ($item['content']['minutes'] ?? null) === null) {
            throw ValidationException::withMessages(['extra_percent' => 'Este examen no tiene límite de tiempo.']);
        }
        DB::transaction(function () use ($courseId, $itemId, $item, $studentIds, $percent, $attempts, $closesAt, $reason): void {
            if ($percent === 0 && $attempts === 0 && $closesAt === null) {
                DB::table('assessment_exceptions')->where('assessment_id', $itemId)->whereIn('student_id', $studentIds)->delete();
            } else {
                DB::table('assessment_exceptions')->upsert(array_map(fn (string $id): array => ['tenant_id' => $this->context->tenantId(), 'assessment_id' => $itemId, 'student_id' => $id, 'extra_percent' => $percent, 'extra_attempts' => $attempts,
                    'closes_at' => $closesAt === null ? null : Carbon::parse($closesAt), 'reason' => $reason, 'created_by' => $this->context->userId(), 'created_at' => now()], $studentIds),
                    ['tenant_id', 'assessment_id', 'student_id'], ['extra_percent', 'extra_attempts', 'closes_at', 'reason', 'created_by', 'created_at']);
            }
            $this->context->elevate(fn () => $this->stretch($itemId, $item, $studentIds, $closesAt));
            foreach ($studentIds as $id) {
                // El motivo no va: puede ser de salud y la auditoría la leen más personas
                $this->audit->note('exam.exception', 'person', $id, ['name' => $item['title'], 'course' => $courseId, 'item' => $itemId, 'percent' => $percent, 'attempts' => $attempts, 'closes_at' => $closesAt]);
            }
        });
        if ($percent > 0 || $attempts > 0 || $closesAt !== null) {
            event(new ExamExcepted($courseId, $itemId, $item['title'], $studentIds, $percent, $attempts, $item['closes_at'], $closesAt === null ? null : Carbon::parse($closesAt)->toIso8601String()));
        }
    }

    public function close(string $courseId, string $itemId, string $attemptId, string $reason): void
    {
        $item = $this->exam($courseId, $itemId);
        $student = $this->attempt($itemId, $attemptId)->user_id;
        $this->quiz->closeByTeacher($attemptId);
        $this->audit->note('exam.closed', 'person', $student, ['name' => $item['title'], 'course' => $courseId, 'item' => $itemId, 'reason' => $reason]);
    }

    public function setCode(string $courseId, string $itemId, ?string $code): void
    {
        $item = $this->exam($courseId, $itemId);
        $this->context->elevate(fn () => $this->access->setCode($itemId, (string) $this->context->tenantId(), $code));
        $this->audit->note('exam.code', 'course_item', $itemId, ['name' => $item['title'], 'course' => $courseId]);
    }

    /** @return list<array{kind: string, at: string}> */
    public function events(string $courseId, string $itemId, string $attemptId): array
    {
        $this->exam($courseId, $itemId);
        $attempt = $this->attempt($itemId, $attemptId);

        return array_values(DB::table('exam_events')->where('submission_id', $attempt->id)->orderBy('at')->orderBy('id')->get(['kind', 'at'])->map(fn (stdClass $e): array => ['kind' => $e->kind, 'at' => $e->at])->all());
    }

    /**
     * Pregunta por pregunta, con el primer intento de cada quien: en el segundo ya la conocía.
     *
     * @return array{enough: int, questions: list<array<string, mixed>>}
     */
    public function analysis(string $courseId, string $itemId): array
    {
        $this->exam($courseId, $itemId);

        return $this->context->elevate(function () use ($itemId): array {
            $first = DB::table('submissions')->where('course_item_id', $itemId)->where('mode', 'QUIZ')->where('status', 'FINISHED')->orderBy('attempt_number')->get(['id', 'user_id', 'grade_percent'])->unique('user_id');
            $grades = $first->pluck('grade_percent', 'id')->map(fn (mixed $g): float => (float) $g);
            $rows = DB::table('submission_items as i')->join('question_versions as v', 'v.id', '=', 'i.question_version_id')->whereIn('i.submission_id', $first->pluck('id')->all())
                ->leftJoin('submission_answers as a', fn ($j) => $j->on('a.submission_item_id', '=', 'i.id')->where('a.attempt_number', 1))
                ->orderBy('i.position')->get(['i.submission_id', 'i.score_fraction', 'v.question_id', 'v.kind', 'v.prompt_json', 'a.response_json'])->groupBy('question_id');

            return ['enough' => self::ENOUGH, 'questions' => array_values($rows->map(function (Collection $all) use ($grades): array {
                /** @var stdClass $newest */
                $newest = $all->last();
                $prompt = json_decode($newest->prompt_json, true, flags: JSON_THROW_ON_ERROR);
                $base = ['id' => $newest->question_id, 'kind' => $newest->kind, 'stem' => (string) $prompt['stem'], 'answers' => $all->count()];
                if ($all->count() < self::ENOUGH) {
                    return [...$base, 'right' => null, 'tells' => null, 'chosen' => null];
                }
                $fraction = fn (stdClass $r): float => max(0.0, (float) $r->score_fraction);

                return [...$base, 'right' => (int) round(100 * $all->avg($fraction)), 'tells' => self::tells(array_values($all->sortBy(fn (stdClass $r): float => $grades[$r->submission_id])->map($fraction)->all())), 'chosen' => self::chosen($all, $prompt)];
            })->all())];
        });
    }

    /**
     * Cuánto distingue a quien sabe: lo que acierta el tercio con mejor nota menos lo que acierta el tercio con peor nota.
     *
     * @param  list<float>  $fractions  de la nota más baja a la más alta
     */
    private static function tells(array $fractions): int
    {
        $third = max(1, intdiv(count($fractions), 3));

        return (int) round(100 * (array_sum(array_slice($fractions, -$third)) - array_sum(array_slice($fractions, 0, $third))) / $third);
    }

    /**
     * La opción más elegida, en las preguntas de elegir una.
     *
     * @param  Collection<int, stdClass>  $all
     * @param  array<string, mixed>  $prompt
     * @return array{text: string, percent: int}|null
     */
    private static function chosen(Collection $all, array $prompt): ?array
    {
        $options = array_column(is_array($prompt['options'] ?? null) ? $prompt['options'] : [], 'text', 'id');
        $picked = $all->map(fn (stdClass $r): mixed => json_decode($r->response_json ?? '{}', true)['selected'] ?? null)->filter(fn (mixed $id): bool => is_string($id) && isset($options[$id]))->countBy()->sortDesc();
        $id = $picked->keys()->first();

        return $id === null ? null : ['text' => (string) $options[$id], 'percent' => (int) round(100 * $picked->first() / $all->count())];
    }

    /**
     * Quien está rindiendo recibe su nuevo plazo sin tener que volver a entrar.
     *
     * @param  array<string, mixed>  $item
     * @param  list<string>  $studentIds
     */
    private function stretch(string $itemId, array $item, array $studentIds, ?string $ownClose): void
    {
        $general = $item['closes_at'] === null ? null : Carbon::parse($item['closes_at']);
        $closes = $ownClose === null ? $general : Carbon::parse($ownClose);
        foreach (DB::table('submissions')->where('course_item_id', $itemId)->where('mode', 'QUIZ')->where('status', 'IN_PROGRESS')->whereIn('user_id', $studentIds)->lockForUpdate()->get(['id', 'user_id', 'started_at', 'expires_at', 'grace_until']) as $attempt) {
            $config = $this->quiz->personal($attempt->user_id, $itemId, $item['content']);
            $limits = array_filter([$config['minutes'] === null ? null : Carbon::parse($attempt->started_at)->addMinutes($config['minutes']), $closes]);
            if ($limits === []) {
                continue;
            }
            $ends = min($limits);
            // Quitar una excepción no le acorta el examen a quien ya empezó
            if ($attempt->expires_at !== null && $ends->lte(Carbon::parse($attempt->expires_at))) {
                continue;
            }
            DB::table('submissions')->where('id', $attempt->id)->update(['expires_at' => $ends, 'grace_until' => $attempt->grace_until === null ? null : $ends->copy()->addMinutes($config['grace'] ?? 1)]);
        }
    }

    /** Para responder; cuando eso se acaba, lo que queda para entregar. */
    private static function left(stdClass $attempt): int
    {
        $ends = Carbon::parse($attempt->expires_at);
        if ($ends->isPast() && $attempt->grace_until !== null) {
            $ends = Carbon::parse($attempt->grace_until);
        }

        return max(0, (int) Carbon::now()->diffInSeconds($ends, false));
    }

    private function attempt(string $itemId, string $attemptId): stdClass
    {
        return $this->context->elevate(fn (): ?stdClass => DB::table('submissions')->where('id', $attemptId)->where('course_item_id', $itemId)->where('mode', 'QUIZ')->first(['id', 'user_id'])) ?? abort(404);
    }

    /** @return array<string, mixed> como lo tienen los alumnos, no como está en el borrador */
    private function exam(string $courseId, string $itemId): array
    {
        foreach ($this->courses->published($courseId)['sections'] ?? [] as $section) {
            foreach ($section['items'] as $item) {
                if ($item['id'] === $itemId && $item['type'] === 'QUIZ') {
                    return $item;
                }
            }
        }
        abort(404);
    }
}
