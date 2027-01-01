<?php

declare(strict_types=1);

namespace App\Modules\LiveGames\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\LiveGames\Domain\Score;
use App\Modules\Questions\Application\Contracts\LiveBank;
use App\Modules\Questions\Application\Contracts\LiveWriting;
use App\Modules\Questions\Application\Contracts\QuestionStyles;
use App\Shared\Tenancy\TenantContext;
use Closure;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/**
 * Lo que mueve una partida: abrirla, entrar, pasar de pregunta, responder y terminarla. El reloj es siempre el del
 * servidor, y que una pregunta cerró se sabe por la hora: nadie tiene que avisarlo.
 */
final readonly class Games
{
    /** Lo que se espera entre «Siguiente» y la pregunta: alcanza para que llegue a todos los teléfonos. */
    private const int COUNTDOWN = 3000;

    /** Sin una pantalla del docente abierta todo este rato, la partida termina sola. */
    private const int MINUTES_ALONE = 10;

    private const int HOURS_MAX = 4;

    public const int QUESTIONS_MAX = 30;

    /** Cuánto puede durar cada pregunta. */
    public const array SECONDS = [10, 20, 30, 60, 90, 120];

    public function __construct(private TenantContext $context, private CurrentPerson $person, private CourseDirectory $courses, private CourseStanding $standing, private LiveBank $bank, private LiveWriting $writing, private GameItem $items, private LiveChannel $channel, private QuestionStyles $styles) {}

    /**
     * Lo que ve el docente antes de abrir una.
     *
     * @return array<string, mixed>
     */
    public function start(string $courseId): array
    {
        $this->courses->authorize($courseId);
        $this->sweep();

        return ['open' => $this->listed([$courseId]), ...($this->isKinder($courseId) ? ['quizzes' => [], 'topics' => []] : $this->bank->sources($courseId))];
    }

    /**
     * @param  list<string>  $quizIds
     * @param  list<string>  $topicIds
     * @param  array{string, array<array-key, mixed>}|null  $written  las que se escribieron para esta partida, pegadas y en el formulario: entran todas, antes que las demás
     * @param  string|null  $itemId  la actividad del curso desde donde se juega; null: una partida suelta, sin dejar rastro
     * @param  string  $style  con cuál se proyecta y se responde
     * @return string la partida
     */
    public function open(string $courseId, array $quizIds, array $topicIds, int $count, int $seconds, ?array $written = null, ?string $itemId = null, string $style = 'INTENSE'): string
    {
        $this->courses->authorize($courseId);
        if ($this->isKinder($courseId)) {
            self::refuse('NOT_FOR_KINDER', 'Las partidas en vivo no son para los más pequeños.');
        }
        if ($this->courses->published($courseId) === null) {
            self::refuse('NOT_SHOWN', 'Muestra el curso a tus alumnos para poder jugar.');
        }
        $style = $this->styles->settle($style);
        $activity = $itemId === null ? null : $this->items->toPlay($courseId, $itemId);
        $dealt = $quizIds === [] && $topicIds === [] ? ['titles' => [], 'versions' => []] : $this->bank->deal($courseId, $quizIds, $topicIds, $count);
        $versions = array_slice(array_values(array_unique([...($written === null ? [] : $this->writing->keep($courseId, ...$written)), ...$dealt['versions']])), 0, self::QUESTIONS_MAX);
        if ($versions === []) {
            self::refuse('NO_QUESTIONS', $written === null ? 'Ahí no hay preguntas para jugar. Elige otro cuestionario u otra categoría.' : 'Ninguna de las preguntas que escribiste se puede jugar. Revisa lo que falta.');
        }
        $title = $activity ?? (implode(' + ', $dealt['titles']) ?: 'Preguntas de la clase');
        $this->sweep();

        return $this->asServer(function () use ($courseId, $versions, $title, $itemId, $seconds, $style): string {
            $id = (string) Str::uuid7();
            $tenant = $this->context->tenantId();
            $row = ['id' => $id, 'tenant_id' => $tenant, 'course_id' => $courseId, 'activity_id' => $itemId, 'host_id' => $this->person->id(), 'title' => Str::limit($title, 190), 'seconds' => $seconds, 'style' => $style, 'host_seen_at' => now(), 'created_at' => now()];
            // El código es único entre las abiertas: si ya salió, se prueba otro
            for ($try = 0; $try < 20; $try++) {
                if (DB::table('live_games')->insertOrIgnore([...$row, 'code' => sprintf('%06d', random_int(0, 999_999))]) === 1) {
                    DB::table('live_game_questions')->insert(array_map(fn (string $version, int $i): array => [
                        'id' => (string) Str::uuid7(), 'tenant_id' => $tenant, 'game_id' => $id, 'position' => $i + 1, 'question_version_id' => $version, 'seed' => random_int(1, PHP_INT_MAX),
                    ], $versions, array_keys($versions)));

                    return $id;
                }
            }
            self::refuse('NO_CODE', 'No se pudo abrir la partida. Inténtalo otra vez.');
        });
    }

    /** @return list<array{id: string, course_id: string, title: string, code: string, players: int}> las abiertas en los cursos de este alumno */
    public function mine(): array
    {
        $this->sweep();

        // La de una actividad que todavía no se le abre no se le ofrece
        return $this->listed(array_keys($this->courses->attended($this->person->id())), fn (stdClass $g): bool => $g->activity_id === null || $this->items->isOpenFor($g->course_id, $g->activity_id));
    }

    /** @return list<array{id: string, course_id: string, title: string, code: string, players: int}> las abiertas desde esa actividad */
    public function ofItem(string $courseId, string $itemId): array
    {
        $this->sweep();

        return $this->listed([$courseId], fn (stdClass $g): bool => $g->activity_id === $itemId);
    }

    /** Con el código de otro curso se responde lo mismo que con uno inventado. */
    public function byCode(string $code): stdClass
    {
        $this->sweep();
        $game = $this->context->elevate(fn (): ?stdClass => DB::table('live_games')->where('code', $code)->where('status', '<>', 'FINISHED')->first(['id', 'course_id']));
        if ($game === null || ! $this->attends($game->course_id)) {
            throw new HttpResponseException(new JsonResponse(['code' => 'NO_GAME', 'message' => 'No hay una partida abierta con ese código en tus cursos. Revisa los números.'], 404));
        }

        return $game;
    }

    /** Entrar es repetible: quien recarga la página vuelve a su sitio, con sus puntos. */
    public function join(string $gameId): stdClass
    {
        $game = $this->forStudent($gameId);
        if ($game->activity_id !== null && ! $this->items->isOpenFor($game->course_id, $game->activity_id)) {
            self::refuse('ITEM_LOCKED', 'Esta partida es de una actividad que todavía no se abre para ti. Mira en el curso qué te falta.');
        }
        if ($game->status !== 'FINISHED') {
            $this->context->elevate(fn (): int => DB::table('live_game_players')->insertOrIgnore(['tenant_id' => $this->context->tenantId(), 'game_id' => $gameId, 'user_id' => $this->person->id(), 'joined_at' => now()]));
        }

        return $game;
    }

    /** La partida, si este alumno está hoy en su curso. */
    public function forStudent(string $gameId): stdClass
    {
        $game = $this->find($gameId);
        abort_unless($this->attends($game->course_id), 404);

        return $game;
    }

    /** La partida, si esta persona edita su curso. */
    public function forHost(string $gameId): stdClass
    {
        $game = $this->find($gameId);
        $this->courses->authorize($game->course_id);

        return $game;
    }

    /** Su pantalla sigue abierta. */
    public function seen(stdClass $game): void
    {
        if ($game->status !== 'FINISHED' && Carbon::parse($game->host_seen_at)->lt(now()->subSeconds(20))) {
            $this->context->elevate(fn (): int => DB::table('live_games')->where('id', $game->id)->update(['host_seen_at' => now()]));
        }
    }

    /**
     * Empieza, pasa a la siguiente o, después de la última, termina.
     *
     * @param  int  $from  en cuál estaba quien tocó el botón: tocarlo dos veces no salta una pregunta
     */
    public function next(string $gameId, int $from): void
    {
        $this->forHost($gameId);
        $this->change($gameId, function (stdClass $game) use ($from): ?array {
            if ($game->status === 'FINISHED' || $game->position !== $from || self::isOpen($game)) {
                return null;
            }
            $position = DB::table('live_game_questions')->where('game_id', $game->id)->where('position', '>', $game->position)->min('position');
            if ($position === null) {
                return self::ended();
            }
            $opens = self::now() + self::COUNTDOWN;

            return ['status' => 'PLAYING', 'position' => $position, 'opens_ms' => $opens, 'closes_ms' => $opens + 1000 * $game->seconds, 'host_seen_at' => now()];
        });
    }

    /** Cierra la pregunta sin esperar al reloj. */
    public function close(string $gameId, int $position): void
    {
        $this->forHost($gameId);
        $this->shut($gameId, $position);
    }

    public function finish(string $gameId): void
    {
        $this->forHost($gameId);
        $this->change($gameId, fn (stdClass $game): ?array => $game->status === 'FINISHED' ? null : [...self::ended(), ...(self::isOpen($game) ? ['closes_ms' => self::now()] : [])]);
    }

    /**
     * Guarda la única respuesta de esta persona. No dice si acertó: eso se sabe cuando la pregunta cierra, igual para todos.
     *
     * @param  array<array-key, mixed>  $response
     */
    public function answer(string $gameId, string $questionId, array $response): void
    {
        // La hora de llegada, antes de cualquier espera
        $at = self::now();
        $activity = $this->forStudent($gameId);
        $me = $this->person->id();
        $late = fn (): never => self::refuse('QUESTION_CLOSED', 'Se acabó el tiempo de esta pregunta.');

        $this->asServer(function () use ($gameId, $questionId, $response, $me, $at, $late): void {
            // Compartido: cien respuestas a la vez no se esperan entre sí, pero el docente no cierra en medio de una
            $game = DB::table('live_games')->where('id', $gameId)->sharedLock()->sole();
            $question = DB::table('live_game_questions')->where('game_id', $gameId)->where('position', $game->position)->first();
            if ($game->status !== 'PLAYING' || $question === null || $question->id !== $questionId || $at < $game->opens_ms || $at >= $game->closes_ms) {
                $late();
            }
            if (DB::table('live_game_players')->where('game_id', $gameId)->where('user_id', $me)->doesntExist()) {
                self::refuse('NOT_IN_GAME', 'Entra a la partida para responder.');
            }
            $checked = $this->bank->check($question->question_version_id, (int) $question->seed, $response);
            $spent = $at - $game->opens_ms;
            $saved = DB::table('live_game_answers')->insertOrIgnore([
                'tenant_id' => $this->context->tenantId(), 'game_id' => $gameId, 'question_id' => $questionId, 'user_id' => $me, 'response_json' => json_encode($checked['response'], JSON_THROW_ON_ERROR),
                'fraction' => round($checked['fraction'], 5), 'spent_ms' => $spent, 'points' => Score::of($checked['fraction'], $spent, 1000 * $game->seconds), 'answered_at' => now(),
            ]);
            if ($saved === 0) {
                self::refuse('ALREADY_ANSWERED', 'Ya respondiste esta pregunta.');
            }
        });

        // Entró y respondió: con la primera basta
        if ($activity->activity_id !== null && $this->context->elevate(fn (): int => DB::table('live_game_answers')->where('game_id', $gameId)->where('user_id', $me)->count()) === 1) {
            $this->items->done($activity->course_id, $activity->activity_id);
        }
        if ($this->everyoneAnswered($gameId, $questionId)) {
            $this->shut($gameId, null, $questionId);
        }
    }

    public static function now(): int
    {
        return (int) now()->getTimestampMs();
    }

    /** Se está respondiendo, o en la cuenta regresiva. */
    public static function isOpen(stdClass $game): bool
    {
        return $game->status === 'PLAYING' && self::now() < $game->closes_ms;
    }

    public function levelOf(string $courseId): ?string
    {
        return $this->context->elevate(fn (): ?string => $this->standing->about([$courseId])[$courseId]['level'] ?? null);
    }

    public static function refuse(string $code, string $message): never
    {
        throw new HttpResponseException(new JsonResponse(['code' => $code, 'message' => $message], 409));
    }

    /** Se mira después de guardar: de dos que llegan juntos, el último ya ve al otro. */
    private function everyoneAnswered(string $gameId, string $questionId): bool
    {
        return $this->context->elevate(fn (): bool => DB::table('live_game_answers')->where('question_id', $questionId)->count() >= DB::table('live_game_players')->where('game_id', $gameId)->count());
    }

    private function shut(string $gameId, ?int $position, ?string $questionId = null): void
    {
        $this->change($gameId, fn (stdClass $game): ?array => ! self::isOpen($game) || ($position !== null && $game->position !== $position)
            || ($questionId !== null && DB::table('live_game_questions')->where('id', $questionId)->value('position') !== $game->position)
            ? null : ['closes_ms' => self::now(), 'opens_ms' => min($game->opens_ms, self::now())]);
    }

    /**
     * Un cambio a la vez por partida. Se avisa por el canal cuando ya quedó guardado.
     *
     * @param  Closure(stdClass): (array<string, mixed>|null)  $with  null: nada que cambiar
     */
    private function change(string $gameId, Closure $with): void
    {
        $version = $this->asServer(function () use ($gameId, $with): ?int {
            $game = DB::table('live_games')->where('id', $gameId)->lockForUpdate()->sole();
            $changes = $with($game);
            if ($changes === null) {
                return null;
            }
            DB::table('live_games')->where('id', $gameId)->update([...$changes, 'version' => $game->version + 1]);

            return $game->version + 1;
        });
        if ($version !== null) {
            $this->channel->moved($gameId, $version);
        }
    }

    private function find(string $gameId): stdClass
    {
        $this->sweep();

        return $this->context->elevate(fn (): ?stdClass => DB::table('live_games')->where('id', $gameId)->first()) ?? abort(404);
    }

    /** Termina las que se quedaron sin docente. Lo hace cualquiera que mire una: no hace falta una tarea aparte. */
    private function sweep(): void
    {
        $this->context->elevate(fn (): int => DB::table('live_games')->where('status', '<>', 'FINISHED')
            ->where(fn (Builder $q) => $q->where('host_seen_at', '<', now()->subMinutes(self::MINUTES_ALONE))->orWhere('created_at', '<', now()->subHours(self::HOURS_MAX)))
            ->update([...self::ended(), 'version' => DB::raw('version + 1')]));
    }

    /** @return array{status: string, finished_at: Carbon} */
    private static function ended(): array
    {
        return ['status' => 'FINISHED', 'finished_at' => now()];
    }

    /**
     * @param  list<string>  $courseIds
     * @param  (Closure(stdClass): bool)|null  $only
     * @return list<array{id: string, course_id: string, title: string, code: string, players: int}>
     */
    private function listed(array $courseIds, ?Closure $only = null): array
    {
        $games = $courseIds === [] ? collect() : $this->context->elevate(fn (): Collection => DB::table('live_games as g')->whereIn('course_id', $courseIds)->where('status', '<>', 'FINISHED')->orderByDesc('created_at')
            ->get(['id', 'course_id', 'activity_id', 'title', 'code', DB::raw('(select count(*) from live_game_players p where p.tenant_id = g.tenant_id and p.game_id = g.id) as players')]));

        return array_values($games->filter(fn (stdClass $g): bool => $only === null || $only($g))
            ->map(fn (stdClass $g): array => ['id' => $g->id, 'course_id' => $g->course_id, 'title' => $g->title, 'code' => $g->code, 'players' => (int) $g->players])->all());
    }

    private function attends(string $courseId): bool
    {
        return isset($this->courses->attended($this->person->id())[$courseId]);
    }

    private function isKinder(string $courseId): bool
    {
        return $this->levelOf($courseId) === 'KINDER';
    }

    /**
     * @template T
     *
     * @param  Closure(): T  $work
     * @return T
     */
    private function asServer(Closure $work): mixed
    {
        return $this->context->elevate(fn (): mixed => DB::transaction($work));
    }
}
