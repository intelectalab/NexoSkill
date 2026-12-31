<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Courses\Application\Contracts\CourseProgress;
use App\Modules\Courses\Domain\Events\WorkFinished;
use App\Modules\Files\Application\Contracts\AudioStore;
use App\Modules\Questions\Domain\AttemptPolicy;
use App\Modules\Questions\Domain\ExamRules;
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
 * @phpstan-type Config array{questions: list<array{id: string, points: float}>, minutes: int|null, attempts: int, policy: string, shuffle: bool, answers: string, behaviour?: string, per_page?: int, sequential?: bool, expired?: string, grace?: int|null, delay?: int, wrong_penalty?: float, partial?: bool, bands?: list<array{from: int, text: string}>, picks?: list<array{topic: string, level: int|null, count: int, points: float}>, layout?: string, style?: string, question_seconds?: int|null, extra?: int}
 */
final readonly class RunQuiz
{
    /** Lo que puede tardar la red en traer la última respuesta. */
    private const int TOLERANCE = 5;

    private const int MAX_DRAFT = 65536;

    private const int MAX_EVENTS = 500;

    /** Un simulacro se rinde igual: cambian sus preguntas, su puntaje y su resultado (RunMock). */
    private const array MODES = ['QUIZ', 'MOCK'];

    public function __construct(private TenantContext $context, private Judge $judge, private Attempts $attempts, private QuestionAudio $audio, private AudioStore $audios, private CourseProgress $progress, private ExamPool $pool, private ExamAccess $access, private GameBoards $games) {}

    /**
     * Lo publicado, con el tiempo y los intentos de más que tiene esta persona.
     *
     * @param  Config  $config
     * @return Config
     */
    public function personal(string $studentId, string $itemId, array $config): array
    {
        $own = $this->context->elevate(fn (): ?stdClass => DB::table('assessment_exceptions')->where('assessment_id', $itemId)->where('student_id', $studentId)->first(['extra_percent', 'extra_attempts']));
        if ($own === null) {
            return $config;
        }
        $more = fn (?int $time): ?int => $time === null ? null : (int) ceil($time * (100 + $own->extra_percent) / 100);

        return [...$config, 'minutes' => $more($config['minutes']), 'grace' => $more($config['grace'] ?? null), 'question_seconds' => $more($config['question_seconds'] ?? null), 'attempts' => $config['attempts'] + $own->extra_attempts, 'extra' => $own->extra_percent];
    }

    /**
     * La portada: cuánto dura, qué intentos hizo y si tiene uno a medias.
     *
     * @param  Config  $config
     * @return array<string, mixed>
     */
    public function overview(string $studentId, string $itemId, array $config, ?string $closesAt, ?string $ip): array
    {
        $this->closeLate($studentId, $itemId);

        return $this->context->elevate(function () use ($studentId, $itemId, $config, $closesAt, $ip): array {
            $attempts = $this->all($studentId, $itemId);
            $access = $this->access->of($itemId);
            $open = $attempts->firstWhere('status', 'IN_PROGRESS');
            $graded = array_values($attempts->whereNotNull('grade_percent')->map(fn (stdClass $a): float => (float) $a->grade_percent)->all());

            $percent = $attempts->contains('status', 'IN_REVIEW') ? null : AttemptPolicy::from($config['policy'])->pick($graded);

            return [
                'questions' => count($config['questions']) + array_sum(array_column($config['picks'] ?? [], 'count')), 'minutes' => $config['minutes'], 'policy' => $config['policy'],
                'attempts_max' => $config['attempts'], 'attempts_left' => max(0, $config['attempts'] - $this->used($studentId, $attempts)),
                'answers' => $config['answers'], 'closes_at' => $closesAt, 'closed' => self::isPast($closesAt),
                'open' => $open?->id,
                'percent' => $percent, 'message' => ExamRules::message($config['bands'] ?? [], $percent),
                'rules' => ['grace' => $config['grace'] ?? null, 'extra' => ($config['extra'] ?? 0) > 0, ...ExamRules::of([...$config, 'max_exits' => $access['max_exits']])->toArray()],
                'needs_code' => $access['code'] !== null, 'outside' => ! $this->access->allows($access['networks'], $ip), 'next_at' => self::nextAt($attempts, $config['delay'] ?? 0),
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
    public function start(string $studentId, string $courseId, string $itemId, array $config, ?string $closesAt, ?string $code = null, ?string $ip = null): string
    {
        $this->closeLate($studentId, $itemId);

        return $this->asServer(function () use ($studentId, $courseId, $itemId, $config, $closesAt, $code, $ip): string {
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
            if (self::nextAt($attempts, $config['delay'] ?? 0) !== null) {
                self::refuse('TOO_SOON', 'Todavía no puedes empezar otro intento: hay que esperar un poco entre uno y otro.');
            }
            $this->access->check($studentId, $itemId, $code, $ip);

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
            $picks = $config['picks'] ?? [];
            $hands = $this->pool->hand($courseId, $picks, array_keys($points), games: ($config['behaviour'] ?? '') === 'IMMEDIATE');
            foreach ($hands as $k => $hand) {
                if (count($hand) < $picks[$k]['count']) {
                    self::refuse('NOT_ENOUGH_QUESTIONS', 'Este examen se quedó sin preguntas suficientes. Avísale a tu docente.');
                }
                array_push($chosen, ...$hand);
            }
            abort_if($chosen === [], 404);
            if ($config['shuffle']) {
                shuffle($chosen);
            }

            $id = (string) Str::uuid7();
            $now = Carbon::now();
            // Lo que ocurra primero: se acaba su tiempo o cierra el cuestionario
            $limits = array_filter([$config['minutes'] === null ? null : $now->copy()->addMinutes($config['minutes']), $closesAt === null ? null : Carbon::parse($closesAt)]);
            $ends = $limits === [] ? null : min($limits);
            $rules = ExamRules::of([...$config, 'max_exits' => $this->access->of($itemId)['max_exits']]);
            $created = DB::table('submissions')->insertOrIgnore([
                'id' => $id, 'tenant_id' => $this->context->tenantId(), 'user_id' => $studentId, 'mode' => 'QUIZ', 'assessment_id' => $itemId, 'course_id' => $courseId, 'course_item_id' => $itemId,
                'attempt_number' => (int) $attempts->max('attempt_number') + 1, 'started_at' => $now, 'page_started_at' => $now, 'expires_at' => $ends,
                'grace_until' => $ends !== null && $rules->expired === 'GRACE' ? $ends->copy()->addMinutes($config['grace'] ?? 1) : null, 'rules_json' => json_encode($rules->toArray(), JSON_THROW_ON_ERROR),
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
        $this->passLate($studentId, $attemptId);

        return $this->context->elevate(function () use ($studentId, $itemId, $attemptId, $config, $closesAt): array {
            $attempts = $this->all($studentId, $itemId);
            $attempt = $attempts->firstWhere('id', $attemptId);
            abort_if($attempt === null, 404);
            // Con otro intento abierto podría copiarlas. Y después del cierre todavía se reciben respuestas unos segundos
            $free = ! $attempts->contains('status', 'IN_PROGRESS');
            // Si alguien tiene otra fecha, las respuestas esperan a que termine la última persona
            $last = $closesAt === null ? null : collect([$closesAt, DB::table('assessment_exceptions')->where('assessment_id', $itemId)->max('closes_at')])->filter()->map(fn (mixed $at): Carbon => Carbon::parse((string) $at))->max();
            $closed = $last !== null && self::isPast($last->copy()->addSeconds(self::TOLERANCE + 1)->toIso8601String());
            $noneLeft = $config !== null && $this->used($studentId, $attempts) >= $config['attempts'];
            $shown = $free && match ($config['answers'] ?? 'NEVER') {
                'END' => $noneLeft || $closed,
                'CLOSE' => $closed,
                default => false,
            };

            return ['answers' => $config['answers'] ?? 'NEVER', 'message' => ExamRules::message($config['bands'] ?? [], $attempt->grade_percent === null ? null : (float) $attempt->grade_percent),
                ...$this->paper($attempt, $studentId, $shown && $attempt->status !== 'EXPIRED')];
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
        $rules = self::rules($attempt);
        $live = $rules->behaviour !== 'DEFERRED';
        $inGrace = $running && ($attempt->grace_until ?? null) !== null && self::isPast($attempt->expires_at);
        $ids = $items->pluck('id')->all();
        $results = $running && ! $live ? collect() : DB::table('submission_answers')->whereIn('submission_item_id', $ids)->orderBy('attempt_number')->get(['submission_item_id', 'response_json', 'response_body'])->keyBy('submission_item_id');
        $reviews = $running ? [] : $this->attempts->reviews($ids);
        // Una respuesta abierta calificada se ve siempre: ahí está el comentario del docente
        $visible = $items->filter(fn (stdClass $i): bool => $running
            // Si solo se avanza, recibe la página en la que está: ni las que pasó ni las que vienen
            ? ! $rules->sequential || $rules->page($i->position) === $attempt->page
            : $shown || isset($reviews[$i->id]));

        return [
            'id' => $attempt->id, 'number' => $attempt->attempt_number, 'running' => $running, 'reason' => $attempt->end_reason, 'answers_shown' => $shown,
            'percent' => $attempt->grade_percent === null ? null : (float) $attempt->grade_percent,
            'seconds_left' => $running && $attempt->expires_at !== null ? self::secondsLeft($inGrace ? $attempt->grace_until : $attempt->expires_at) : null,
            'question_left' => $running && ! $inGrace ? self::pageLeft($attempt, $rules, $visible->first()) : null,
            'grace' => $inGrace, 'rules' => $rules->toArray(), 'page' => $running && $rules->sequential ? $attempt->page : null, 'exits' => $running ? $this->exits($attempt->id) : 0,
            'total' => $items->count(),
            'questions' => array_values($visible->map(fn (stdClass $item): array => [
                'id' => $item->id, 'kind' => $item->kind, 'points' => (float) $item->max_points, 'position' => $items->search($item) + 1,
                'prompt' => $this->attempts->prompt($item, $studentId),
                ...($running ? $this->draftOf($item, $studentId, $results->get($item->id)) : $this->resultOf($item, $results->get($item->id), $reviews[$item->id] ?? null, $shown, $studentId)),
                // El tablero guardado como respuesta lleva lo que no se ve: al alumno le llega el suyo
                ...(Judge::isGame(Attempts::version($item)) ? ['response' => null, 'board' => $this->games->show($item, $studentId)] : []),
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
            $item = $this->answerable($attempt, $questionItemId);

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

    /**
     * Comprueba una pregunta sin entregar todo, si el docente lo permite. Repetir la petición con la misma clave no gasta otra oportunidad.
     *
     * @param  array<array-key, mixed>  $response
     * @return array<string, mixed> cómo le fue
     */
    public function check(string $studentId, string $attemptId, string $questionItemId, string $key, array $response): array
    {
        return $this->asServer(function () use ($studentId, $attemptId, $questionItemId, $key, $response): array {
            $attempt = $this->locked($studentId, $attemptId);
            $rules = self::rules($attempt);
            if ($rules->behaviour === 'DEFERRED') {
                self::refuse('AT_THE_END', 'Este cuestionario se corrige al entregar.');
            }
            $before = DB::table('submission_answers')->where('submission_item_id', $questionItemId)->where('user_id', $studentId)->orderBy('attempt_number')->get(['attempt_number', 'idempotency_key', 'response_body', 'points_obtained']);
            $same = $before->firstWhere('idempotency_key', $key);
            if ($same !== null) {
                /** @var array<string, mixed> $result */
                $result = json_decode($same->response_body, true, flags: JSON_THROW_ON_ERROR);

                return $result;
            }
            $item = $this->answerable($attempt, $questionItemId);
            unset($response['url']);
            $json = json_encode($response, JSON_THROW_ON_ERROR);
            if (strlen($json) > self::MAX_DRAFT) {
                throw ValidationException::withMessages(['response' => 'Tu respuesta es muy larga: acórtala.']);
            }
            $checked = $this->judge->check(Attempts::version($item), $response, $rules->behaviour === 'IMMEDIATE' ? PHP_INT_MAX : $before->count() + 1, ExamRules::TRIES);
            if (isset($checked['response']['recording'])) {
                $this->audio->checkRecording($checked['response']['recording'], $studentId);
            }
            $this->attempts->write($item, $studentId, $checked, $before, $key, hash('sha256', $json));
            DB::table('submission_items')->where('id', $item->id)->update(['draft_json' => $json]);
            if ($checked['closed'] && $checked['fraction'] !== null) {
                $this->weigh($item, $rules);
            }

            return $checked['result'];
        });
    }

    /**
     * Una jugada de un juego. Solo en los que se corrigen al momento: ahí decir si acertó no cambia nada.
     *
     * @param  array<string, mixed>  $move
     * @return array{board: array<string, mixed>, result: array<string, mixed>|null}
     */
    public function move(string $studentId, string $attemptId, string $questionItemId, int $turn, array $move): array
    {
        return $this->asServer(function () use ($studentId, $attemptId, $questionItemId, $turn, $move): array {
            $attempt = $this->locked($studentId, $attemptId);
            $rules = self::rules($attempt);
            $item = $this->answerable($attempt, $questionItemId);
            abort_if($rules->behaviour === 'DEFERRED' || ! Judge::isGame(Attempts::version($item)), 404);
            $played = $this->games->move($item, $studentId, $turn, $move);
            if ($played['closed'] !== null) {
                $this->attempts->write($item, $studentId, $played['closed'], collect(), (string) Str::uuid7(), hash('sha256', (string) $played['board']['turn']));
                $played['closed']['fraction'] === null || $this->weigh($item, $rules);
            }

            return ['board' => $played['board'], 'result' => $this->attempts->result($played['closed']['result'] ?? null, $studentId)];
        });
    }

    /** Pasa a la página siguiente cuando no se puede volver. Pedirlo dos veces no salta ninguna. */
    public function advance(string $studentId, string $attemptId, int $from): void
    {
        $this->asServer(function () use ($studentId, $attemptId, $from): void {
            $attempt = $this->locked($studentId, $attemptId);
            self::stillAnswers($attempt);
            $rules = self::rules($attempt);
            $last = $rules->page((int) DB::table('submission_items')->where('submission_id', $attemptId)->max('position'));
            if ($rules->sequential && $attempt->page === $from && $from < $last) {
                DB::table('submissions')->where('id', $attemptId)->update(['page' => $from + 1, 'page_started_at' => now()]);
            }
        });
    }

    /**
     * Anota que salió de la ventana o se le cortó la conexión. Es un indicio para el docente. Si el examen tiene un
     * límite de salidas, que el alumno conoce desde antes de empezar, al llegar a él se entrega lo que tiene.
     *
     * @param  int  $ago  hace cuántos segundos pasó: un corte se avisa recién al volver
     * @return array{exits: int, finished: bool}
     */
    public function note(string $studentId, string $attemptId, string $kind, int $ago): array
    {
        [$exits, $over] = $this->asServer(function () use ($studentId, $attemptId, $kind, $ago): array {
            $attempt = $this->locked($studentId, $attemptId);
            if ($attempt->status !== 'IN_PROGRESS') {
                return [$this->exits($attemptId), false];
            }
            $at = Carbon::now()->subSeconds($ago)->max(Carbon::parse($attempt->started_at));
            $events = DB::table('exam_events')->where('submission_id', $attemptId);
            // Con dos pestañas llegan dos avisos de la misma salida
            if ($events->clone()->count() < self::MAX_EVENTS && $events->clone()->where('kind', $kind)->where('at', '>', $at->copy()->subSeconds(2))->doesntExist()) {
                $this->log($attemptId, $kind, $at);
            }
            $exits = $this->exits($attemptId);
            $limit = self::rules($attempt)->maxExits;

            return [$exits, $limit !== null && $exits >= $limit];
        });
        if ($over) {
            $this->close($attemptId, reason: 'EXITS');
            $this->grade($attemptId);
        }

        return ['exits' => $exits, 'finished' => $over];
    }

    /** Lo cierra su docente. Quien llama ya comprobó que el intento es de su curso. */
    public function closeByTeacher(string $attemptId): void
    {
        $this->close($attemptId, reason: 'TEACHER');
        $this->grade($attemptId);
    }

    /** Guarda la voz del alumno para responder una pregunta de «Hablar». Devuelve el archivo. */
    public function record(string $studentId, string $attemptId, string $questionItemId, UploadedFile $recording): string
    {
        $this->asServer(function () use ($studentId, $attemptId, $questionItemId): void {
            $attempt = $this->locked($studentId, $attemptId);
            abort_unless($this->attempts->items($attemptId)->contains(fn (stdClass $i): bool => $i->id === $questionItemId && $i->kind === 'speak'), 404);
            self::stillAnswers($attempt);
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

    private function close(string $attemptId, bool $onlyLate = false, ?string $reason = null): void
    {
        $this->asServer(function () use ($attemptId, $onlyLate, $reason): void {
            $attempt = DB::table('submissions')->where('id', $attemptId)->whereIn('mode', self::MODES)->lockForUpdate()->first(['id', 'user_id', 'status', 'expires_at', 'grace_until', 'rules_json', 'course_id', 'course_item_id', 'page_started_at']);
            // Quien llega segundo encuentra el intento ya cerrado
            if ($attempt === null || $attempt->status !== 'IN_PROGRESS' || ($onlyLate && ! self::isLate($attempt) && ! self::isLeft($attempt))) {
                return;
            }
            $ends = $attempt->grace_until ?? $attempt->expires_at;
            if (self::isLate($attempt) && self::rules($attempt)->expired !== 'SUBMIT') {
                // Había que entregar antes de que se acabara: el intento se gastó, pero no tiene nota
                DB::table('submissions')->where('id', $attemptId)->update(['status' => 'EXPIRED', 'end_reason' => 'DISCARDED', 'finished_at' => $ends]);

                return;
            }
            $onTime = $ends === null || Carbon::now()->lt(Carbon::parse($ends));
            DB::table('submissions')->where('id', $attemptId)->update([
                'status' => 'IN_REVIEW', 'end_reason' => $reason ?? ($onTime && ! $onlyLate ? 'SUBMITTED' : 'TIME'), 'finished_at' => $onTime ? now() : $ends,
            ]);
            $this->log($attemptId, 'SENT', Carbon::now());
            if ($attempt->course_item_id !== null) {
                $this->progress->complete($attempt->user_id, $attempt->course_id, $attempt->course_item_id);
            }
        });
    }

    private function grade(string $attemptId): void
    {
        $this->asServer(function () use ($attemptId): void {
            $attempt = DB::table('submissions')->where('id', $attemptId)->lockForUpdate()->first(['user_id', 'status', 'course_id', 'course_item_id', 'penalty', 'rules_json']);
            $rules = $attempt === null ? new ExamRules : self::rules($attempt);
            if ($attempt === null || $attempt->status !== 'IN_REVIEW') {
                return;
            }
            $items = $this->attempts->items($attemptId);
            $tried = $rules->behaviour === 'DEFERRED' ? collect() : DB::table('submission_answers')->whereIn('submission_item_id', $items->pluck('id')->all())->orderBy('attempt_number')
                ->get(['submission_item_id', 'attempt_number', 'points_obtained', 'response_json'])->groupBy('submission_item_id');
            $byTeacher = DB::table('manual_reviews')->whereIn('submission_item_id', $items->pluck('id')->all())->pluck('submission_item_id')->all();

            foreach ($items as $item) {
                if ($item->points_obtained !== null || $item->answered_at !== null || in_array($item->id, $byTeacher, true)) {
                    continue;
                }
                $draft = $item->draft_json === null ? null : json_decode($item->draft_json, true, flags: JSON_THROW_ON_ERROR);
                $version = Attempts::version($item);
                $before = $tried->get($item->id) ?? collect();
                if ($before->isNotEmpty() && (! is_array($draft) || $this->judge->draft($version, $draft) === null)) {
                    // Ya había probado y la dejó a medias: se cierra con lo último que comprobó
                    $draft = json_decode((string) $before->last()?->response_json, true, flags: JSON_THROW_ON_ERROR);
                }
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
                $this->attempts->write($item, $attempt->user_id, $checked, $before, (string) Str::uuid7(), hash('sha256', json_encode($draft, JSON_THROW_ON_ERROR)));
                if ($attempt->rules_json !== null && $checked['fraction'] !== null) {
                    $this->weigh($item, $rules);
                }
            }
            if ((float) $attempt->penalty > 0) {
                // Solo lo respondido y fallado por completo resta. En blanco, nunca
                DB::table('submission_items')->where('submission_id', $attemptId)->whereNotNull('answered_at')->where('points_obtained', 0)->update(['points_obtained' => -(float) $attempt->penalty]);
            }
            $this->attempts->settle($attemptId);
            // Recién ahora hay nota: lo que dependía de ella se vuelve a mirar
            if ($attempt->course_id !== null && DB::table('submissions')->where('id', $attemptId)->value('status') === 'FINISHED') {
                // El que se completa al aprobarlo espera a tener su nota
                $attempt->course_item_id === null || $this->progress->complete($attempt->user_id, $attempt->course_id, $attempt->course_item_id);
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

    /**
     * Quien vuelve después de que se acabó el tiempo de su pregunta sigue en la próxima. En la última se queda, para entregar.
     */
    private function passLate(string $studentId, string $attemptId): void
    {
        $this->asServer(function () use ($studentId, $attemptId): void {
            $attempt = DB::table('submissions')->where('id', $attemptId)->where('user_id', $studentId)->where('status', 'IN_PROGRESS')->lockForUpdate()->first(['id', 'expires_at', 'rules_json', 'page', 'page_started_at']);
            if ($attempt === null || self::rules($attempt)->questionSeconds === null || self::isPast($attempt->expires_at)) {
                return;
            }
            $items = $this->attempts->items($attemptId);
            // La que ya se corrigió espera a que lea cómo le fue
            if (self::pageOver($attempt, self::rules($attempt)) && $items->firstWhere('position', $attempt->page)?->answered_at === null && $attempt->page < (int) $items->max('position')) {
                DB::table('submissions')->where('id', $attemptId)->update(['page' => $attempt->page + 1, 'page_started_at' => now()]);
            }
        });
    }

    /** Hasta cuándo puede responder la pregunta en la que está. Null: no tiene su propio tiempo. */
    private static function pageEnds(stdClass $attempt, ExamRules $rules): ?Carbon
    {
        return $rules->questionSeconds === null || ($attempt->page_started_at ?? null) === null ? null : Carbon::parse($attempt->page_started_at)->addSeconds($rules->questionSeconds);
    }

    private static function pageOver(stdClass $attempt, ExamRules $rules): bool
    {
        return self::pageEnds($attempt, $rules)?->addSeconds(self::TOLERANCE)->isPast() ?? false;
    }

    private static function pageLeft(stdClass $attempt, ExamRules $rules, ?stdClass $item): ?int
    {
        $ends = $item === null || $item->answered_at !== null ? null : self::pageEnds($attempt, $rules);

        return $ends === null ? null : max(0, (int) ceil(Carbon::now()->diffInSeconds($ends, false)));
    }

    /** Pone lo que vale una pregunta cerrada, con las reglas del intento. */
    private function weigh(stdClass $item, ExamRules $rules): void
    {
        $max = (float) $item->max_points;
        $fractions = array_values(DB::table('submission_answers')->where('submission_item_id', $item->id)->whereNotNull('points_obtained')->orderBy('attempt_number')->pluck('points_obtained')->map(fn (mixed $p): float => (float) $p / $max)->all());
        $worth = $rules->worth($fractions);
        DB::table('submission_items')->where('id', $item->id)->update(['points_obtained' => round($worth * $max, 2), 'score_fraction' => round($worth, 5)]);
    }

    /** La pregunta, si ese intento todavía la puede responder. */
    private function answerable(stdClass $attempt, string $questionItemId): stdClass
    {
        self::stillAnswers($attempt);
        $item = $this->attempts->items($attempt->id)->firstWhere('id', $questionItemId);
        abort_if($item === null, 404);
        $rules = self::rules($attempt);
        if ($rules->sequential && $rules->page($item->position) !== $attempt->page) {
            self::refuse('NAVIGATION_LOCKED', 'Ya pasaste esa pregunta: en este examen no se vuelve atrás.');
        }
        if ($item->answered_at !== null) {
            self::refuse('ALREADY_ANSWERED', 'Esta pregunta ya se corrigió. Recarga la página para ver tu resultado.');
        }
        if (self::pageOver($attempt, $rules)) {
            self::refuse('QUESTION_TIME', 'Se acabó el tiempo de esta pregunta. Lo que guardaste antes sigue ahí.');
        }

        return $item;
    }

    private static function stillAnswers(stdClass $attempt): void
    {
        if ($attempt->status !== 'IN_PROGRESS' || self::isLate($attempt)) {
            self::refuse('QUIZ_FINISHED', 'Se acabó el tiempo. Lo que guardaste antes ya está entregado.');
        }
        if ($attempt->grace_until !== null && Carbon::now()->gt(Carbon::parse($attempt->expires_at)->addSeconds(self::TOLERANCE))) {
            self::refuse('ONLY_HAND_IN', 'Se acabó el tiempo para responder. Lo que guardaste sigue ahí: entrégalo ahora.');
        }
    }

    private static function rules(stdClass $attempt): ExamRules
    {
        $rules = $attempt->rules_json ?? null;

        return $rules === null ? new ExamRules : ExamRules::of(json_decode($rules, true, flags: JSON_THROW_ON_ERROR));
    }

    private function log(string $attemptId, string $kind, Carbon $at): void
    {
        DB::table('exam_events')->insert(['tenant_id' => $this->context->tenantId(), 'submission_id' => $attemptId, 'kind' => $kind, 'at' => $at]);
    }

    private function exits(string $attemptId): int
    {
        return DB::table('exam_events')->where('submission_id', $attemptId)->where('kind', 'LEFT')->count();
    }

    /**
     * Desde cuándo puede empezar otro intento. Null: ya puede.
     *
     * @param  Collection<int, stdClass>  $attempts
     */
    private static function nextAt(Collection $attempts, int $delay): ?string
    {
        $last = $attempts->max('finished_at');
        $next = $last === null || $delay === 0 ? null : Carbon::parse($last)->addMinutes($delay);

        return $next?->isFuture() ? $next->toIso8601String() : null;
    }

    /** @return array<string, mixed> */
    private function draftOf(stdClass $item, string $studentId, ?stdClass $answer): array
    {
        $result = $this->attempts->result($answer === null ? null : json_decode($answer->response_body, true, flags: JSON_THROW_ON_ERROR), $studentId);
        if ($item->answered_at !== null && $answer !== null) {
            return ['response' => $this->attempts->response(json_decode($answer->response_json, true, flags: JSON_THROW_ON_ERROR), $studentId), 'answered' => true, 'problem' => null, 'result' => $result];
        }
        $draft = $item->draft_json === null ? null : json_decode($item->draft_json, true, flags: JSON_THROW_ON_ERROR);
        $state = is_array($draft) ? $this->judge->draft(Attempts::version($item), $draft) : null;

        return ['response' => is_array($draft) ? $this->attempts->response($draft, $studentId) : null, 'answered' => $state !== null, 'problem' => $state['problem'] ?? null, ...($result === null ? [] : ['result' => $result])];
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

        return ['response' => is_array($response) ? $this->attempts->response($response, $studentId) : null, 'answered' => $answer !== null, 'problem' => null, 'result' => $this->attempts->result($result, $studentId), 'review' => $review];
    }

    /** @return Collection<int, stdClass> los intentos de este alumno, en orden */
    private function all(string $studentId, string $itemId): Collection
    {
        return DB::table('submissions')->where('user_id', $studentId)->where('course_item_id', $itemId)->where('mode', 'QUIZ')->orderBy('attempt_number')
            ->get(['id', 'attempt_number', 'status', 'end_reason', 'grade_percent', 'started_at', 'expires_at', 'grace_until', 'rules_json', 'page', 'page_started_at', 'finished_at', 'course_id']);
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
        return DB::table('submissions')->where('id', $attemptId)->where('user_id', $studentId)->whereIn('mode', self::MODES)->lockForUpdate()->first(['id', 'status', 'started_at', 'expires_at', 'grace_until', 'rules_json', 'page', 'page_started_at']) ?? abort(404);
    }

    private static function isLate(stdClass $attempt): bool
    {
        return $attempt->expires_at !== null && Carbon::now()->gt(Carbon::parse($attempt->grace_until ?? $attempt->expires_at)->addSeconds(self::TOLERANCE));
    }

    /** Con reloj por pregunta y sin hora de fin: se fue a la mitad y no volvió en un día. */
    private static function isLeft(stdClass $attempt): bool
    {
        $seconds = self::rules($attempt)->questionSeconds;

        return $attempt->expires_at === null && $seconds !== null && $attempt->page_started_at !== null && Carbon::now()->gt(Carbon::parse($attempt->page_started_at)->addSeconds($seconds)->addDay());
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
