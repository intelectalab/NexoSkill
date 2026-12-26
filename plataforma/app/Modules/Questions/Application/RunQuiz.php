<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Courses\Application\Contracts\CourseProgress;
use App\Modules\Courses\Domain\Events\WorkFinished;
use App\Modules\Files\Application\Contracts\AudioStore;
use App\Modules\Questions\Domain\AttemptPolicy;
use App\Shared\Tenancy\TenantContext;
use Closure;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Un cuestionario: se responde todo y se corrige al entregar. El reloj es el del servidor.
 *
 * Cerrar y corregir son dos pasos. Cerrar es inmediato y pasa una sola vez, aunque lleguen veinte pedidos.
 * Corregir puede esperar: si el servicio de matemática no responde, el intento queda entregado y se termina después.
 *
 * @phpstan-type Config array{questions: list<array{id: string, points: float}>, minutes: int|null, attempts: int, policy: string, shuffle: bool, answers: string}
 */
final readonly class RunQuiz
{
    /** Lo que puede tardar la red en traer la última respuesta. */
    private const int TOLERANCE = 5;

    private const int MAX_DRAFT = 65536;

    /** Un simulacro se rinde igual: cambian sus preguntas, su puntaje y su resultado (RunMock). */
    private const array MODES = ['QUIZ', 'MOCK'];

    public function __construct(private TenantContext $context, private Judge $judge, private Attempts $attempts, private QuestionAudio $audio, private AudioStore $audios, private CourseProgress $progress) {}

    /**
     * La portada: cuánto dura, qué intentos hizo y si tiene uno a medias.
     *
     * @param  Config  $config
     * @return array<string, mixed>
     */
    public function overview(string $studentId, string $itemId, array $config, ?string $closesAt): array
    {
        $this->closeLate($studentId, $itemId);

        return $this->context->elevate(function () use ($studentId, $itemId, $config, $closesAt): array {
            $attempts = $this->all($studentId, $itemId);
            $open = $attempts->firstWhere('status', 'IN_PROGRESS');
            $graded = array_values($attempts->whereNotNull('grade_percent')->map(fn (stdClass $a): float => (float) $a->grade_percent)->all());

            return [
                'questions' => count($config['questions']), 'minutes' => $config['minutes'], 'policy' => $config['policy'],
                'attempts_max' => $config['attempts'], 'attempts_left' => max(0, $config['attempts'] - $this->used($studentId, $attempts)),
                'answers' => $config['answers'], 'closes_at' => $closesAt, 'closed' => self::isPast($closesAt),
                'open' => $open?->id,
                'percent' => $attempts->contains('status', 'IN_REVIEW') ? null : AttemptPolicy::from($config['policy'])->pick($graded),
                'attempts' => array_values($attempts->where('status', '<>', 'IN_PROGRESS')->map(fn (stdClass $a): array => [
                    'id' => $a->id, 'number' => $a->attempt_number, 'finished_at' => $a->finished_at, 'reason' => $a->end_reason,
                    'percent' => $a->grade_percent === null ? null : (float) $a->grade_percent,
                ])->all()),
            ];
        });
    }

    /**
     * Empieza un intento, o devuelve el que está a medias. Con dos pestañas a la vez, las dos siguen el mismo.
     *
     * @param  Config  $config
     * @return string el intento
     */
    public function start(string $studentId, string $courseId, string $itemId, array $config, ?string $closesAt): string
    {
        $this->closeLate($studentId, $itemId);

        return $this->asServer(function () use ($studentId, $courseId, $itemId, $config, $closesAt): string {
            $attempts = $this->all($studentId, $itemId);
            $open = $attempts->firstWhere('status', 'IN_PROGRESS');
            if ($open !== null) {
                return $open->id;
            }
            if (self::isPast($closesAt)) {
                self::refuse('QUIZ_CLOSED', 'Este cuestionario ya cerró.');
            }
            if ($this->used($studentId, $attempts) >= $config['attempts']) {
                self::refuse('NO_ATTEMPTS', 'Ya usaste todos tus intentos.');
            }

            $points = array_column($config['questions'], 'points', 'id');
            $rows = DB::table('questions as q')->join('question_versions as v', 'v.id', '=', 'q.current_version_id')
                ->whereIn('q.id', array_keys($points))->get(['q.id', 'v.id as version_id'])->keyBy('id');
            $chosen = [];
            foreach ($points as $id => $worth) {
                $row = $rows->get($id);
                if ($row !== null) {
                    $row->max_points = $worth;
                    $chosen[] = $row;
                }
            }
            abort_if($chosen === [], 404);
            if ($config['shuffle']) {
                shuffle($chosen);
            }

            $id = (string) Str::uuid7();
            $now = Carbon::now();
            // Lo que ocurra primero: se acaba su tiempo o cierra el cuestionario
            $limits = array_filter([$config['minutes'] === null ? null : $now->copy()->addMinutes($config['minutes']), $closesAt === null ? null : Carbon::parse($closesAt)]);
            $created = DB::table('submissions')->insertOrIgnore([
                'id' => $id, 'tenant_id' => $this->context->tenantId(), 'user_id' => $studentId, 'mode' => 'QUIZ', 'assessment_id' => $itemId, 'course_id' => $courseId, 'course_item_id' => $itemId,
                'attempt_number' => (int) $attempts->max('attempt_number') + 1, 'started_at' => $now, 'expires_at' => $limits === [] ? null : min($limits),
            ]);
            if ($created === 1) {
                $this->attempts->add($id, $studentId, $chosen);
            }

            return $this->all($studentId, $itemId)->last()->id ?? abort(404);
        });
    }

    /**
     * El intento, para seguir respondiendo o para revisarlo.
     *
     * @param  Config|null  $config  null: el docente ya quitó el cuestionario del curso
     * @return array<string, mixed>
     */
    public function show(string $studentId, string $itemId, string $attemptId, ?array $config, ?string $closesAt): array
    {
        $this->closeLate($studentId, $itemId);

        return $this->context->elevate(function () use ($studentId, $itemId, $attemptId, $config, $closesAt): array {
            $attempts = $this->all($studentId, $itemId);
            $attempt = $attempts->firstWhere('id', $attemptId);
            abort_if($attempt === null, 404);
            // Con otro intento abierto podría copiarlas. Y después del cierre todavía se reciben respuestas unos segundos
            $free = ! $attempts->contains('status', 'IN_PROGRESS');
            $closed = $closesAt !== null && self::isPast(Carbon::parse($closesAt)->addSeconds(self::TOLERANCE + 1)->toIso8601String());
            $noneLeft = $config !== null && $this->used($studentId, $attempts) >= $config['attempts'];
            $shown = $free && match ($config['answers'] ?? 'NEVER') {
                'END' => $noneLeft || $closed,
                'CLOSE' => $closed,
                default => false,
            };

            return ['answers' => $config['answers'] ?? 'NEVER', ...$this->paper($attempt, $studentId, $shown)];
        });
    }

    /**
     * Las preguntas de un intento, para seguir respondiendo o para revisarlas. Quien llama ya tiene permiso de servidor.
     *
     * @param  bool  $shown  si ya se pueden ver las respuestas correctas
     * @return array<string, mixed>
     */
    public function paper(stdClass $attempt, string $studentId, bool $shown): array
    {
        $running = $attempt->status === 'IN_PROGRESS';
        $items = $this->attempts->items($attempt->id);
        $ids = $items->pluck('id')->all();
        $results = $running ? collect() : DB::table('submission_answers')->whereIn('submission_item_id', $ids)->get(['submission_item_id', 'response_json', 'response_body'])->keyBy('submission_item_id');
        $reviews = $running ? [] : $this->attempts->reviews($ids);
        // Una respuesta abierta calificada se ve siempre: ahí está el comentario del docente
        $visible = $items->filter(fn (stdClass $i): bool => $running || $shown || isset($reviews[$i->id]));

        return [
            'id' => $attempt->id, 'number' => $attempt->attempt_number, 'running' => $running, 'reason' => $attempt->end_reason, 'answers_shown' => $shown,
            'percent' => $attempt->grade_percent === null ? null : (float) $attempt->grade_percent,
            'seconds_left' => $running && $attempt->expires_at !== null ? self::secondsLeft($attempt->expires_at) : null,
            'total' => $items->count(),
            'questions' => array_values($visible->map(fn (stdClass $item): array => [
                'id' => $item->id, 'kind' => $item->kind, 'points' => (float) $item->max_points, 'position' => $items->search($item) + 1,
                'prompt' => $this->attempts->prompt($item, $studentId),
                ...($running ? $this->draftOf($item, $studentId) : $this->resultOf($item, $results->get($item->id), $reviews[$item->id] ?? null, $shown, $studentId)),
            ])->all()),
        ];
    }

    /**
     * Guarda lo que lleva escrito. No se corrige hasta que entregue.
     *
     * @param  array<array-key, mixed>|null  $response  null: la deja en blanco
     * @return array{answered: bool, problem: string|null, seconds_left: int|null}
     */
    public function save(string $studentId, string $attemptId, string $questionItemId, ?array $response): array
    {
        return $this->asServer(function () use ($studentId, $attemptId, $questionItemId, $response): array {
            $attempt = $this->locked($studentId, $attemptId);
            if ($attempt->status !== 'IN_PROGRESS' || self::isLate($attempt)) {
                self::refuse('QUIZ_FINISHED', 'Se acabó el tiempo. Lo que guardaste antes ya está entregado.');
            }
            $item = $this->attempts->items($attemptId)->firstWhere('id', $questionItemId);
            abort_if($item === null, 404);

            unset($response['url']);
            if ($item->kind !== 'speak') {
                // Solo «Hablar» lleva una grabación: en otra pregunta sería el archivo de alguien más
                unset($response['recording']);
            }
            $json = $response === null || $response === [] ? null : json_encode($response, JSON_THROW_ON_ERROR);
            if ($json !== null && strlen($json) > self::MAX_DRAFT) {
                throw ValidationException::withMessages(['response' => 'Tu respuesta es muy larga: acórtala.']);
            }
            if ($item->kind === 'speak' && $response !== null) {
                $recording = $response['recording'] ?? null;
                abort_unless(is_string($recording) && Str::isUuid($recording), 422);
                $this->audio->checkRecording($recording, $studentId);
            }
            DB::table('submission_items')->where('id', $item->id)->update(['draft_json' => $json]);
            $draft = $json === null ? null : $this->judge->draft(Attempts::version($item), $response);

            return ['answered' => $draft !== null, 'problem' => $draft['problem'] ?? null, 'seconds_left' => $attempt->expires_at === null ? null : self::secondsLeft($attempt->expires_at)];
        });
    }

    /** Guarda la voz del alumno para responder una pregunta de «Hablar». Devuelve el archivo. */
    public function record(string $studentId, string $attemptId, string $questionItemId, UploadedFile $recording): string
    {
        $this->asServer(function () use ($studentId, $attemptId, $questionItemId): void {
            $attempt = $this->locked($studentId, $attemptId);
            abort_unless($this->attempts->items($attemptId)->contains(fn (stdClass $i): bool => $i->id === $questionItemId && $i->kind === 'speak'), 404);
            if ($attempt->status !== 'IN_PROGRESS' || self::isLate($attempt)) {
                self::refuse('QUIZ_FINISHED', 'Se acabó el tiempo. Lo que guardaste antes ya está entregado.');
            }
        });

        return $this->audios->storeRecording($recording);
    }

    /** Entrega. Pedirlo otra vez, o veinte veces a la vez, no cambia el resultado. */
    public function finish(string $studentId, string $attemptId): void
    {
        $this->asServer(fn (): stdClass => $this->locked($studentId, $attemptId));
        $this->close($attemptId);
        $this->grade($attemptId);
    }

    /** Lo llama la tarea programada, dentro de la institución del intento. */
    public function finishLate(string $attemptId): void
    {
        $this->close($attemptId, onlyLate: true);
        $this->grade($attemptId);
    }

    private function close(string $attemptId, bool $onlyLate = false): void
    {
        $this->asServer(function () use ($attemptId, $onlyLate): void {
            $attempt = DB::table('submissions')->where('id', $attemptId)->whereIn('mode', self::MODES)->lockForUpdate()->first(['id', 'user_id', 'status', 'expires_at', 'course_id', 'course_item_id']);
            // Quien llega segundo encuentra el intento ya cerrado
            if ($attempt === null || $attempt->status !== 'IN_PROGRESS' || ($onlyLate && ! self::isLate($attempt))) {
                return;
            }
            $onTime = $attempt->expires_at === null || Carbon::now()->lt(Carbon::parse($attempt->expires_at));
            DB::table('submissions')->where('id', $attemptId)->update([
                'status' => 'IN_REVIEW', 'end_reason' => $onTime ? 'SUBMITTED' : 'TIME', 'finished_at' => $onTime ? now() : $attempt->expires_at,
            ]);
            if ($attempt->course_item_id !== null) {
                $this->progress->complete($attempt->user_id, $attempt->course_id, $attempt->course_item_id);
            }
        });
    }

    private function grade(string $attemptId): void
    {
        $this->asServer(function () use ($attemptId): void {
            $attempt = DB::table('submissions')->where('id', $attemptId)->lockForUpdate()->first(['user_id', 'status', 'course_id', 'penalty']);
            if ($attempt === null || $attempt->status !== 'IN_REVIEW') {
                return;
            }
            $items = $this->attempts->items($attemptId);
            $byTeacher = DB::table('manual_reviews')->whereIn('submission_item_id', $items->pluck('id')->all())->pluck('submission_item_id')->all();

            foreach ($items as $item) {
                if ($item->points_obtained !== null || in_array($item->id, $byTeacher, true)) {
                    continue;
                }
                $draft = $item->draft_json === null ? null : json_decode($item->draft_json, true, flags: JSON_THROW_ON_ERROR);
                $version = Attempts::version($item);
                if (! is_array($draft) || $this->judge->draft($version, $draft) === null) {
                    DB::table('submission_items')->where('id', $item->id)->update(['points_obtained' => 0, 'score_fraction' => 0, 'is_correct' => false]);

                    continue;
                }
                try {
                    $checked = $this->judge->last($version, $draft);
                } catch (HttpResponseException) {
                    // Falló un servicio, no el alumno: queda sin puntaje y se vuelve a intentar en unos segundos
                    continue;
                }
                $this->attempts->write($item, $attempt->user_id, $checked, collect(), (string) Str::uuid7(), hash('sha256', $item->draft_json));
            }
            if ((float) $attempt->penalty > 0) {
                // Solo lo respondido y fallado por completo resta. En blanco, nunca
                DB::table('submission_items')->where('submission_id', $attemptId)->whereNotNull('answered_at')->where('points_obtained', 0)->update(['points_obtained' => -(float) $attempt->penalty]);
            }
            $this->attempts->settle($attemptId);
            // Recién ahora hay nota: lo que dependía de ella se vuelve a mirar
            if ($attempt->course_id !== null && DB::table('submissions')->where('id', $attemptId)->value('status') === 'FINISHED') {
                event(new WorkFinished($attempt->course_id, $attempt->user_id));
            }
        });
    }

    /** Cierra lo vencido de este alumno sin esperar a la tarea programada. */
    private function closeLate(string $studentId, string $itemId): void
    {
        $late = $this->context->elevate(fn (): array => $this->all($studentId, $itemId)
            ->filter(fn (stdClass $a): bool => $a->status === 'IN_PROGRESS' && self::isLate($a))->pluck('id')->all());
        foreach ($late as $id) {
            $this->finishLate($id);
        }
    }

    /** @return array<string, mixed> */
    private function draftOf(stdClass $item, string $studentId): array
    {
        $draft = $item->draft_json === null ? null : json_decode($item->draft_json, true, flags: JSON_THROW_ON_ERROR);
        $state = is_array($draft) ? $this->judge->draft(Attempts::version($item), $draft) : null;

        return ['response' => is_array($draft) ? $this->attempts->response($draft, $studentId) : null, 'answered' => $state !== null, 'problem' => $state['problem'] ?? null];
    }

    /**
     * @param  array<string, mixed>|null  $review
     * @return array<string, mixed>
     */
    private function resultOf(stdClass $item, ?stdClass $answer, ?array $review, bool $shown, string $studentId): array
    {
        $response = $answer === null ? null : json_decode($answer->response_json, true, flags: JSON_THROW_ON_ERROR);
        $result = match (true) {
            ! $shown => null,
            $answer !== null => json_decode($answer->response_body, true, flags: JSON_THROW_ON_ERROR),
            // En blanco. Sin puntaje todavía, falta que responda el servicio de matemática
            $item->points_obtained !== null => $this->judge->blank(Attempts::version($item)),
            default => null,
        };

        return ['response' => is_array($response) ? $this->attempts->response($response, $studentId) : null, 'answered' => $answer !== null, 'problem' => null, 'result' => $result, 'review' => $review];
    }

    /** @return Collection<int, stdClass> los intentos de este alumno, en orden */
    private function all(string $studentId, string $itemId): Collection
    {
        return DB::table('submissions')->where('user_id', $studentId)->where('course_item_id', $itemId)->where('mode', 'QUIZ')->orderBy('attempt_number')
            ->get(['id', 'attempt_number', 'status', 'end_reason', 'grade_percent', 'started_at', 'expires_at', 'finished_at', 'course_id']);
    }

    /**
     * Cuántos intentos gastó. Si lleva el curso otra vez, los de la vez anterior no cuentan.
     *
     * @param  Collection<int, stdClass>  $attempts
     */
    private function used(string $studentId, Collection $attempts): int
    {
        $from = $attempts->isEmpty() ? null : $this->progress->attemptsFrom($studentId, (string) $attempts->first()->course_id);

        return $from === null ? $attempts->count() : $attempts->filter(fn (stdClass $a): bool => Carbon::parse($a->started_at)->gte(Carbon::parse($from)))->count();
    }

    private function locked(string $studentId, string $attemptId): stdClass
    {
        return DB::table('submissions')->where('id', $attemptId)->where('user_id', $studentId)->whereIn('mode', self::MODES)->lockForUpdate()->first(['id', 'status', 'expires_at']) ?? abort(404);
    }

    private static function isLate(stdClass $attempt): bool
    {
        return $attempt->expires_at !== null && Carbon::now()->gt(Carbon::parse($attempt->expires_at)->addSeconds(self::TOLERANCE));
    }

    private static function isPast(?string $moment): bool
    {
        return $moment !== null && Carbon::now()->gte(Carbon::parse($moment));
    }

    private static function secondsLeft(string $expiresAt): int
    {
        return max(0, (int) ceil(Carbon::now()->diffInSeconds(Carbon::parse($expiresAt), false)));
    }

    /**
     * @template T
     *
     * @param  Closure(): T  $work
     * @return T
     */
    private function asServer(Closure $work): mixed
    {
        return $this->context->elevate(fn () => DB::transaction($work));
    }

    private static function refuse(string $code, string $message): never
    {
        throw new HttpResponseException(new JsonResponse(['code' => $code, 'message' => $message], 409));
    }
}
