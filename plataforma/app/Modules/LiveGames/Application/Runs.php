<?php

declare(strict_types=1);

namespace App\Modules\LiveGames\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseItems;
use App\Modules\Courses\Application\Contracts\CourseProgress;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\LiveGames\Domain\Score;
use App\Modules\Questions\Application\Contracts\LiveBank;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/**
 * La partida programada: cada alumno juega solo, una vez, con las mismas preguntas en su propio orden. El reloj es el del
 * servidor. Como otros todavía no jugaron, al responder solo se dice si acertó: la correcta se ve cuando la actividad
 * cierra y nadie sigue jugando.
 */
final readonly class Runs
{
    /** La cuenta regresiva. Mientras dura, «closes_ms» es igual a «opens_ms»: la pregunta no se entregó y su tiempo no corre. */
    private const int COUNTDOWN = 3000;

    /** Quien se va a la mitad: pasado este rato sin seguir, su partida termina con lo que lleva. */
    private const int MINUTES_AWAY = 10;

    public function __construct(private TenantContext $context, private CurrentPerson $person, private CourseDirectory $courses, private CourseItems $items, private CourseProgress $progress, private LiveBank $bank, private Games $games, private GameView $view) {}

    /**
     * Lo propio de la programada, para la pantalla de la actividad.
     *
     * @param  array<string, mixed>  $base  lo que ya dice la actividad
     * @return array<string, mixed>
     */
    public function around(string $courseId, string $itemId, array $base): array
    {
        $this->sweep($itemId);
        $children = in_array($this->games->levelOf($courseId), ['KINDER', 'PRIMARY'], true);
        $rows = $this->ranking($courseId, $itemId);
        $me = $this->person->id();
        $common = ['players' => count($rows), 'top' => $this->context->elevate(fn (): array => $this->view->top($rows, $children, $me))];

        return [...$base, ...$common, ...($base['staff'] ? ['people' => $this->results($itemId, $base['people'])] : $this->own($courseId, $itemId, $base, $rows[$me] ?? null, $children))];
    }

    /**
     * Empieza, o sigue donde iba. El cierre impide empezar, no terminar.
     *
     * @return array<string, mixed>
     */
    public function start(string $courseId, string $itemId): array
    {
        $me = $this->person->id();
        $open = $this->items->open($me, $courseId, $itemId, GameItem::TYPE);
        $settings = $open['content'];
        if (! GameSettings::isScheduled($settings)) {
            Games::refuse('NOT_SCHEDULED', 'Esta partida se juega en clase, cuando tu docente la abre.');
        }
        $this->sweep($itemId);
        $from = $this->progress->attemptsFrom($me, $courseId);
        $this->context->elevate(function () use ($courseId, $itemId, $me, $open, $settings, $from): void {
            DB::transaction(function () use ($courseId, $itemId, $me, $open, $settings, $from): void {
                // Quien lleva el curso otra vez la juega de nuevo: la de antes deja su lugar
                $from === null || $this->mine($itemId)->where('started_at', '<', $from)->delete();
                if ($this->mine($itemId)->exists()) {
                    return;
                }
                if ($open['closed']) {
                    Games::refuse('ITEM_CLOSED', 'Esta partida ya cerró.');
                }
                $there = array_flip(DB::table('question_versions')->whereIn('id', array_column($settings['questions'], 'version'))->pluck('id')->all());
                $versions = Arr::shuffle(array_values(array_filter(array_column($settings['questions'], 'version'), fn (string $id): bool => isset($there[$id]))));
                $versions === [] && Games::refuse('NO_QUESTIONS', 'Esta partida se quedó sin preguntas. Avísale a tu docente.');
                $id = (string) Str::uuid7();
                $tenant = $this->context->tenantId();
                $opens = Games::now() + self::COUNTDOWN;
                // Dos veces a la vez: la segunda sigue la primera
                if (DB::table('game_runs')->insertOrIgnore(['id' => $id, 'tenant_id' => $tenant, 'course_id' => $courseId, 'activity_id' => $itemId, 'user_id' => $me, 'total' => count($versions), 'seconds' => (int) $settings['seconds'],
                    'opens_ms' => $opens, 'closes_ms' => $opens, 'started_at' => now()]) === 1) {
                    DB::table('game_run_questions')->insert(array_map(fn (string $version, int $i): array => [
                        'tenant_id' => $tenant, 'run_id' => $id, 'position' => $i + 1, 'question_version_id' => $version, 'seed' => random_int(1, PHP_INT_MAX),
                    ], $versions, array_keys($versions)));
                }
            });
        });

        return $this->shown($this->context->elevate(fn (): stdClass => $this->mine($itemId)->sole()));
    }

    /**
     * @param  array<array-key, mixed>  $response
     * @return array<string, mixed>
     */
    public function answer(string $courseId, string $itemId, string $questionId, array $response): array
    {
        // La hora de llegada, antes de cualquier espera
        $at = Games::now();
        $this->attending($courseId);
        $run = $this->context->elevate(fn (): stdClass => DB::transaction(function () use ($itemId, $questionId, $response, $at): stdClass {
            $run = $this->mine($itemId)->lockForUpdate()->first() ?? abort(404);
            $question = $this->question($run);
            if ($run->status !== 'PLAYING' || $question->id !== $questionId || $at < $run->opens_ms || $at >= $run->closes_ms) {
                Games::refuse($question->id === $questionId && $question->response_json !== null ? 'ALREADY_ANSWERED' : 'QUESTION_CLOSED', $question->id === $questionId && $question->response_json !== null ? 'Ya respondiste esta pregunta.' : 'Se acabó el tiempo de esta pregunta.');
            }
            $checked = $this->bank->check($question->question_version_id, (int) $question->seed, $response);
            $spent = $at - $run->opens_ms;
            $points = Score::of($checked['fraction'], $spent, 1000 * $run->seconds);
            DB::table('game_run_questions')->where('id', $question->id)->update(['response_json' => json_encode($checked['response'], JSON_THROW_ON_ERROR), 'fraction' => round($checked['fraction'], 5), 'points' => $points, 'answered_at' => now()]);
            // Respondida, ya no corre el reloj
            $changes = ['closes_ms' => $at, 'points' => $run->points + $points, 'hits' => $run->hits + ($checked['fraction'] >= 1 ? 1 : 0), 'spent_ms' => $run->spent_ms + ($checked['fraction'] > 0 ? $spent : 0)];
            DB::table('game_runs')->where('id', $run->id)->update($changes);

            return (object) [...(array) $run, ...$changes];
        }));
        // Con participar alcanza para abrir lo que sigue, igual que en clase
        $this->progress->complete($this->person->id(), $courseId, $itemId);

        return $this->shown($run);
    }

    /**
     * @param  int  $from  en cuál estaba: tocarlo dos veces no salta una pregunta
     * @return array<string, mixed>
     */
    public function next(string $courseId, string $itemId, int $from): array
    {
        $this->attending($courseId);
        $run = $this->context->elevate(fn (): stdClass => DB::transaction(function () use ($itemId, $from): stdClass {
            $run = $this->mine($itemId)->lockForUpdate()->first() ?? abort(404);
            if ($run->status !== 'PLAYING' || $run->position !== $from || Games::now() < $run->closes_ms || self::waits($run, $this->question($run))) {
                return $run;
            }
            $opens = Games::now() + self::COUNTDOWN;
            $changes = $run->position >= $run->total ? ['status' => 'FINISHED', 'finished_at' => now()]
                : ['position' => $run->position + 1, 'opens_ms' => $opens, 'closes_ms' => $opens];
            DB::table('game_runs')->where('id', $run->id)->update($changes);

            return (object) [...(array) $run, ...$changes];
        }));
        $this->ended($courseId, $itemId, $run);

        return $this->shown($run);
    }

    /**
     * @param  array<string, mixed>  $base
     * @param  array{id: string, points: int, place: int}|null  $row
     * @return array<string, mixed>
     */
    private function own(string $courseId, string $itemId, array $base, ?array $row, bool $children): array
    {
        $from = $this->progress->attemptsFrom($this->person->id(), $courseId);
        $run = $this->context->elevate(fn (): ?stdClass => $this->mine($itemId)->when($from !== null, fn (Builder $q) => $q->where('started_at', '>=', $from))->first());
        $over = $run !== null && $run->status === 'FINISHED';
        $isDone = $base['done'] || ($run !== null && $this->ended($courseId, $itemId, $run));

        return ['done' => $isDone, 'run' => $run === null ? null : $this->shown($run),
            // Entre niños no se dice en qué puesto quedó
            'place' => ! $over || $children || $row === null || $row['points'] === 0 ? null : $row['place'],
            'review' => $over && $base['closed'] && ! $this->someonePlays($itemId) ? $this->review($run) : null];
    }

    /** Llegó al final sin responder ninguna: también la jugó. */
    private function ended(string $courseId, string $itemId, stdClass $run): bool
    {
        $isOver = $run->status === 'FINISHED' && $run->position === $run->total;

        return $isOver && $this->progress->complete($this->person->id(), $courseId, $itemId);
    }

    /** @return array<string, mixed> por dónde va. Nunca la respuesta correcta: solo si acertó */
    private function shown(stdClass $run): array
    {
        return $this->context->elevate(function () use ($run): array {
            $now = Games::now();
            $waits = $run->status === 'PLAYING' && self::waits($run, $this->question($run));
            if ($waits && $now >= $run->opens_ms) {
                // El tiempo empieza al entregarla, una sola vez: lo que tardó en pedirla no se le descuenta
                DB::table('game_runs')->where('id', $run->id)->where('position', $run->position)->whereColumn('opens_ms', 'closes_ms')
                    ->whereNotExists(fn (Builder $q) => $q->from('game_run_questions as a')->whereColumn('a.run_id', 'game_runs.id')->whereColumn('a.position', 'game_runs.position')->whereNotNull('a.response_json'))
                    ->update(['opens_ms' => $now, 'closes_ms' => $now + 1000 * $run->seconds]);

                return $this->shown(DB::table('game_runs')->where('id', $run->id)->sole());
            }
            $phase = $run->status === 'FINISHED' ? 'FINISHED' : ($waits || $now < $run->closes_ms ? 'QUESTION' : 'RESULT');
            $answers = DB::table('game_run_questions')->where('run_id', $run->id)->where('position', '<=', $run->position)->orderByDesc('position')->get(['id', 'question_version_id', 'seed', 'response_json', 'fraction', 'points']);
            $question = $phase === 'FINISHED' ? null : $answers->first();
            $streak = 0;
            foreach ($phase === 'QUESTION' ? $answers->skip(1) : $answers as $a) {
                if ((float) $a->fraction < 1) {
                    break;
                }
                $streak++;
            }
            $fraction = $question?->fraction === null ? null : (float) $question->fraction;

            return ['phase' => $phase, 'position' => $run->position, 'total' => $run->total, 'seconds' => $run->seconds, 'now' => $now,
                'opens' => $phase === 'QUESTION' ? $run->opens_ms : null, 'closes' => $phase === 'QUESTION' ? ($waits ? $run->opens_ms + 1000 * $run->seconds : $run->closes_ms) : null,
                // Antes de abrirse no viaja: leerla sin que corra el reloj sería ventaja
                'question' => $question === null || $waits ? null : ['id' => $question->id, ...$this->bank->show($question->question_version_id, (int) $question->seed, $this->person->id())],
                'points' => $run->points, 'hits' => $run->hits, 'streak' => $streak,
                // Null: no llegó a responder
                'result' => $phase !== 'RESULT' || $fraction === null ? null : ['state' => $fraction >= 1 ? 'CORRECT' : ($fraction > 0 ? 'PARTIAL' : 'WRONG'), 'won' => (int) $question->points],
            ];
        });
    }

    /** @return list<array<string, mixed>> sus preguntas con la correcta, cuando ya nadie puede jugarla */
    private function review(stdClass $run): array
    {
        return $this->context->elevate(fn (): array => array_values(DB::table('game_run_questions')->where('run_id', $run->id)->orderBy('position')->get()
            ->map(function (stdClass $q): array {
                $response = $q->response_json === null ? null : json_decode($q->response_json, true, flags: JSON_THROW_ON_ERROR);

                return ['id' => $q->id, ...$this->bank->show($q->question_version_id, (int) $q->seed, $this->person->id()), 'answered' => $response !== null, 'result' => $this->bank->solve($q->question_version_id, (int) $q->seed, $response)];
            })->all()));
    }

    /**
     * Los que terminaron y siguen en el curso, del primero al último. Con los mismos puntos va antes quien respondió más rápido.
     *
     * @return array<string, array{id: string, points: int, place: int}>
     */
    private function ranking(string $courseId, string $itemId): array
    {
        $runs = $this->context->elevate(fn (): Collection => DB::table('game_runs as r')->where('r.activity_id', $itemId)->where('r.status', 'FINISHED')
            ->whereExists(fn (Builder $q) => $q->from('enrollments as e')->whereColumn('e.tenant_id', 'r.tenant_id')->whereColumn('e.student_id', 'r.user_id')->where('e.course_id', $courseId)->where('e.status', 'ACTIVE'))
            ->orderByDesc('r.points')->orderBy('r.spent_ms')->orderBy('r.started_at')->orderBy('r.user_id')->get(['r.user_id', 'r.points']));
        $ranking = [];
        foreach ($runs->values() as $i => $r) {
            $ranking[(string) $r->user_id] = ['id' => (string) $r->user_id, 'points' => (int) $r->points, 'place' => $i + 1];
        }

        return $ranking;
    }

    /**
     * Cómo le fue a cada uno, para su docente. No es una nota.
     *
     * @param  list<array{id: string, name: string, state: string}>  $people
     * @return list<array<string, mixed>>
     */
    private function results(string $itemId, array $people): array
    {
        $runs = $this->context->elevate(fn (): Collection => DB::table('game_runs')->where('activity_id', $itemId)->get(['user_id', 'status', 'points', 'hits', 'total']))->keyBy('user_id');

        return array_map(function (array $p) use ($runs): array {
            $run = $runs[$p['id']] ?? null;

            return $run === null ? $p : [...$p, 'points' => $run->points, 'hits' => $run->hits, 'total' => $run->total,
                'state' => $run->status === 'PLAYING' ? 'PLAYING' : ($p['state'] === 'MISSING' ? 'LEFT' : $p['state'])];
        }, $people);
    }

    private function someonePlays(string $itemId): bool
    {
        return $this->context->elevate(fn (): bool => DB::table('game_runs')->where('activity_id', $itemId)->where('status', 'PLAYING')->exists());
    }

    /** Termina las que se dejaron. Lo hace cualquiera que mire la actividad: no hace falta una tarea aparte. */
    private function sweep(string $itemId): void
    {
        $now = Games::now();
        $this->context->elevate(fn (): int => DB::table('game_runs')->where('activity_id', $itemId)->where('status', 'PLAYING')
            ->where(fn (Builder $q) => $q->where('closes_ms', '<', $now - 60_000 * self::MINUTES_AWAY)->orWhere(fn (Builder $w) => $w->where('closes_ms', '<=', $now)->whereColumn('position', 'total')->whereColumn('opens_ms', '<', 'closes_ms')))
            ->update(['status' => 'FINISHED', 'finished_at' => now()]));
    }

    /** Su pregunta todavía no se entregó. */
    private static function waits(stdClass $run, stdClass $question): bool
    {
        return $run->opens_ms === $run->closes_ms && $question->response_json === null;
    }

    private function mine(string $itemId): Builder
    {
        return DB::table('game_runs')->where('activity_id', $itemId)->where('user_id', $this->person->id());
    }

    private function question(stdClass $run): stdClass
    {
        return DB::table('game_run_questions')->where('run_id', $run->id)->where('position', $run->position)->sole();
    }

    private function attending(string $courseId): void
    {
        abort_unless(isset($this->courses->attended($this->person->id())[$courseId]), 404);
    }
}
