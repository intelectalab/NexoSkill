<?php

declare(strict_types=1);

namespace App\Modules\Practice\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Practice\Domain\Answer;
use App\Modules\Practice\Domain\Events\LevelMastered;
use App\Modules\Practice\Domain\Events\PracticeFinished;
use App\Modules\Practice\Domain\LevelState;
use App\Modules\Questions\Application\Contracts\PracticeBank;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Una práctica corta: unas pocas preguntas de un nivel, con repasos entre medio, o de los errores. No cambia ninguna nota. */
final readonly class Practice
{
    public function __construct(private TenantContext $context, private CourseDirectory $courses, private PracticeBank $bank, private ErrorNotebook $errors) {}

    /** @return array<string, mixed> */
    public function start(string $studentId, string $topicId, int $level): array
    {
        $courses = $this->myCourses($studentId);
        if (! in_array($level, $this->bank->topics($courses)[$topicId]['levels'] ?? [], true)) {
            self::nothing('Aquí ya no hay preguntas para practicar.');
        }

        /** @var array<string, list<int>> $known */
        $known = DB::table('skill_mastery')->where('user_id', $studentId)->get(['skill_id', 'level'])->groupBy('skill_id')->map(fn ($rows): array => $rows->pluck('level')->values()->all())->all();

        return $this->open($studentId, $this->bank->start($studentId, $topicId, $level, $courses, array_column($this->errors->list($studentId, $courses), 'id'), $this->errors->due($studentId), $known, self::size()));
    }

    /** @return array<string, mixed> */
    public function drill(string $studentId, ?string $courseId = null): array
    {
        $courses = $this->myCourses($studentId);
        abort_if($courseId !== null && ! in_array($courseId, $courses, true), 404);
        $pending = array_column($this->errors->list($studentId, $courseId === null ? $courses : [$courseId], $courseId !== null), 'id');
        if ($pending === []) {
            self::nothing('Ya no tienes errores por repasar.');
        }

        return $this->open($studentId, $this->bank->startDrill($studentId, $pending, self::size()));
    }

    /** @return array<string, mixed> */
    public function open(string $studentId, string $practiceId): array
    {
        $practice = $this->bank->open($studentId, $practiceId);
        $topic = $practice['topic_id'] === null ? null : ($this->bank->topics($this->myCourses($studentId))[$practice['topic_id']] ?? null);

        return [
            'id' => $practice['id'], 'level' => $practice['level'], 'finished' => $practice['finished'],
            'questions' => array_map(fn (array $q, array $a): array => [...$q, 'topic' => ['id' => $a['topic_id'], 'title' => $a['topic'], 'level' => $a['level']]], $practice['questions'], $practice['about']),
            'topic' => $topic === null ? null : ['id' => $topic['id'], 'title' => $topic['title'], 'unit' => $topic['unit'], 'concept' => $this->bank->concept($topic['id'])],
            'state' => $practice['topic_id'] === null ? null : $this->state($studentId, $practice['topic_id'], (int) $practice['level']),
            'harder' => array_values(array_filter($topic['levels'] ?? [], fn (int $level): bool => $level > $practice['level']))[0] ?? null,
            'easier' => array_reverse(array_filter($topic['levels'] ?? [], fn (int $level): bool => $level < $practice['level']))[0] ?? null,
            'summary' => $practice['finished'] ? $this->summary($studentId, $practice['about']) : null,
        ];
    }

    /**
     * @param  array<array-key, mixed>  $response
     * @return array{result: array<string, mixed>, finished: bool, counted: string|null, state: string|null} state: cómo quedó el nivel de esa pregunta
     */
    public function answer(string $studentId, string $practiceId, string $questionItemId, string $key, array $response): array
    {
        // La respuesta y lo que cambia con ella se guardan juntas, o no se guarda ninguna
        return $this->context->elevate(fn () => DB::transaction(function () use ($studentId, $practiceId, $questionItemId, $key, $response): array {
            $done = $this->bank->answer($studentId, $practiceId, $questionItemId, $key, $response);
            $answer = $done['result']['state'] === 'RETRY' ? null : Answer::of((float) $done['result']['fraction'], $done['try']);
            if ($done['counts'] && $answer !== null) {
                $this->learn($studentId, $done['topic_id'], $done['level'], $answer);
                $this->errors->record($studentId, $done['question_id'], $questionItemId, $answer);
                $this->countToday($studentId, $answer);
            }

            if ($done['finished'] && $done['counts']) {
                $practice = $this->bank->open($studentId, $practiceId);
                // Un repaso de errores no tiene tema
                if ($practice['topic_id'] !== null && $practice['level'] !== null) {
                    event(new PracticeFinished($studentId, $practice['topic_id'], $practice['level']));
                }
            }

            return ['result' => $done['result'], 'finished' => $done['finished'], 'counted' => $answer?->value, 'state' => $this->state($studentId, $done['topic_id'], $done['level'])];
        }));
    }

    /**
     * Con qué se queda: lo que domina y lo que volverá, con su fecha.
     *
     * @param  list<array{question_id: string, topic_id: string, topic: string, level: int}>  $about
     * @return array{mastered: list<array{topic: string, level: int}>, review: list<array{topic: string, on: string}>}
     */
    private function summary(string $studentId, array $about): array
    {
        $states = DB::table('skill_mastery')->where('user_id', $studentId)->where('state', 'MASTERED')->whereIn('skill_id', array_column($about, 'topic_id'))->get(['skill_id', 'level'])
            ->mapWithKeys(fn (stdClass $m): array => ["{$m->skill_id}|{$m->level}" => true])->all();
        $returning = $this->errors->returning($studentId, array_column($about, 'question_id'));
        $mastered = $review = [];
        foreach ($about as $a) {
            isset($states["{$a['topic_id']}|{$a['level']}"]) && $mastered["{$a['topic_id']}|{$a['level']}"] = ['topic' => $a['topic'], 'level' => $a['level']];
            $on = $returning[$a['question_id']] ?? null;
            // De cada tema, lo que vuelve antes
            if ($on !== null && $on < ($review[$a['topic_id']]['on'] ?? '9999')) {
                $review[$a['topic_id']] = ['topic' => $a['topic'], 'on' => $on];
            }
        }

        return ['mastered' => array_values($mastered), 'review' => array_values($review)];
    }

    /** Cuántas preguntas: unos diez minutos según para quién es la institución. */
    private static function size(): int
    {
        return match (DB::table('tenant_settings')->value('level')) {
            'KINDER', 'PRIMARY' => 5,
            'HIGHER', 'CENTER', 'COMPANY' => 8,
            default => 7,
        };
    }

    private static function nothing(string $message): never
    {
        throw new HttpResponseException(new JsonResponse(['code' => 'NOTHING_TO_PRACTICE', 'message' => $message], 409));
    }

    private function learn(string $studentId, string $topicId, int $level, Answer $answer): void
    {
        $key = ['tenant_id' => $this->context->tenantId(), 'user_id' => $studentId, 'skill_id' => $topicId, 'level' => $level];
        DB::table('skill_mastery')->insertOrIgnore($key);
        $now = DB::table('skill_mastery')->where($key)->lockForUpdate()->sole(['state', 'clean_streak', 'answers_count']);
        $next = (new LevelState($now->state, $now->clean_streak))->after($answer);
        DB::table('skill_mastery')->where($key)->update(['state' => $next->state, 'clean_streak' => $next->streak, 'answers_count' => $now->answers_count + 1, 'last_answered_at' => now()]);
        if ($next->state === 'MASTERED' && $now->state !== 'MASTERED') {
            event(new LevelMastered($studentId, $topicId, $level));
        }
    }

    /** El día es el de la institución, no el del servidor. */
    private function countToday(string $studentId, Answer $answer): void
    {
        $right = $answer === Answer::Wrong ? 0 : 1;
        DB::table('daily_activity')->upsert([
            'tenant_id' => $this->context->tenantId(), 'user_id' => $studentId, 'activity_date' => LearningMap::today(), 'questions_answered' => 1, 'correct_answers' => $right,
        ], ['tenant_id', 'user_id', 'activity_date'], [
            'questions_answered' => DB::raw('daily_activity.questions_answered + 1'), 'correct_answers' => DB::raw("daily_activity.correct_answers + $right"),
        ]);
    }

    private function state(string $studentId, string $topicId, int $level): ?string
    {
        return DB::table('skill_mastery')->where('user_id', $studentId)->where('skill_id', $topicId)->where('level', $level)->value('state');
    }

    /** @return list<string> */
    private function myCourses(string $studentId): array
    {
        return array_keys($this->courses->attended($studentId));
    }
}
