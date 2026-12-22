<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Files\Application\Contracts\AudioStore;
use App\Modules\Questions\Application\Contracts\ActivityRunner;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/**
 * Los intentos los escribe el servidor con su permiso: el alumno no puede tocar esas tablas ni leer el banco.
 *
 * @phpstan-import-type Version from Judge
 */
final readonly class RunActivity implements ActivityRunner
{
    public function __construct(private TenantContext $context, private Judge $judge, private QuestionImages $images, private AudioStore $audios, private Attempts $attempts) {}

    public function open(string $studentId, string $courseId, string $itemId, array $questionIds): array
    {
        return $this->asServer(function () use ($studentId, $courseId, $itemId, $questionIds): array {
            return $this->view($studentId, $this->last($studentId, $itemId) ?? $this->start($studentId, $courseId, $itemId, $questionIds, 1));
        });
    }

    public function again(string $studentId, string $courseId, string $itemId, array $questionIds): array
    {
        return $this->asServer(function () use ($studentId, $courseId, $itemId, $questionIds): array {
            $last = $this->last($studentId, $itemId);

            return $this->view($studentId, $last !== null && $last->status === 'IN_PROGRESS' ? $last
                : $this->start($studentId, $courseId, $itemId, $questionIds, ($last->attempt_number ?? 0) + 1));
        });
    }

    public function gather(string $studentId, string $courseId, string $itemId, array $questionIds): array
    {
        return $questionIds === [] ? [] : $this->asServer(function () use ($studentId, $courseId, $itemId, $questionIds): array {
            $attempt = $this->last($studentId, $itemId) ?? $this->start($studentId, $courseId, $itemId, $questionIds, 1);
            // Dos pestañas a la vez: la segunda espera y ya encuentra las nuevas
            DB::table('submissions')->where('id', $attempt->id)->lockForUpdate()->value('id');
            $items = $this->attempts->items($attempt->id);
            $new = $this->versions(array_values(array_diff($questionIds, $items->pluck('question_id')->all())));
            if ($new !== []) {
                $this->attempts->add($attempt->id, $studentId, $new, $items->count());
                DB::table('submissions')->where('id', $attempt->id)->update(['status' => 'IN_PROGRESS', 'end_reason' => null, 'finished_at' => null, 'points_obtained' => null, 'points_max' => null, 'grade_percent' => null]);
                $items = $this->attempts->items($attempt->id);
            }
            $items = $items->whereIn('question_id', $questionIds)->values();

            return array_combine($items->pluck('question_id')->all(), $this->attempts->questions($items, $studentId));
        });
    }

    public function answered(string $studentId, string $itemId): array
    {
        /** @var list<string> */
        return $this->asServer(fn (): array => DB::table('submissions as s')->join('submission_items as i', 'i.submission_id', '=', 's.id')->join('question_versions as v', 'v.id', '=', 'i.question_version_id')
            ->where('s.user_id', $studentId)->where('s.course_item_id', $itemId)->whereNotNull('i.answered_at')->distinct()->pluck('v.question_id')->all());
    }

    public function best(string $studentId, array $itemIds): array
    {
        return $itemIds === [] ? [] : array_map(floatval(...), $this->asServer(fn (): array => DB::table('submissions')->where('user_id', $studentId)->whereIn('course_item_id', $itemIds)
            ->where('status', '<>', 'IN_PROGRESS')->whereNotNull('grade_percent')->groupBy('course_item_id')->selectRaw('course_item_id, max(grade_percent) as best')->pluck('best', 'course_item_id')->all()));
    }

    public function answer(string $studentId, string $itemId, string $questionItemId, string $key, array $response): array
    {
        return $this->asServer(function () use ($studentId, $itemId, $questionItemId, $key, $response): array {
            [$attempt, $item] = $this->locked($studentId, $itemId, $questionItemId);

            return $this->outcome($attempt->id, $this->attempts->respond($attempt, $item, $studentId, $key, $response)['result']);
        });
    }

    public function move(string $studentId, string $itemId, string $questionItemId, int $turn, array $move): array
    {
        return $this->asServer(function () use ($studentId, $itemId, $questionItemId, $turn, $move): array {
            [$attempt, $item] = $this->locked($studentId, $itemId, $questionItemId);
            $version = Attempts::version($item);
            [$played, $state] = $this->state($item->id);
            $open = $attempt->status === 'IN_PROGRESS' && $item->answered_at === null;
            // Una jugada repetida por la red, o hecha en otra pestaña, no se juega otra vez
            $counts = $open && $turn === $played;

            $after = $this->judge->play($version, $state, $counts ? $move : null, (int) $item->seed, self::milliseconds());
            $result = null;
            if ($counts) {
                DB::table('game_states')->upsert(['tenant_id' => $this->context->tenantId(), 'submission_item_id' => $item->id, 'turn' => ++$played,
                    'state_json' => json_encode($after['state'], JSON_THROW_ON_ERROR), 'updated_at' => now()], ['tenant_id', 'submission_item_id'], ['turn', 'state_json', 'updated_at']);
                if ($after['over']) {
                    $result = $this->write($attempt->id, $item, $studentId, $this->judge->verdict($version, $after['state'], 1), collect(), (string) Str::uuid7(), hash('sha256', (string) $played));
                }
            } elseif (! $open) {
                $saved = DB::table('submission_answers')->where('submission_item_id', $item->id)->value('response_body');
                $result = is_string($saved) ? (array) json_decode($saved, true, flags: JSON_THROW_ON_ERROR) : null;
            }
            $outcome = $this->outcome($attempt->id, $result ?? []);

            return ['board' => ['turn' => $played, ...$this->images->linked($after['view'], $studentId)], 'result' => $result, 'finished' => $outcome['finished'], 'percent' => $outcome['percent']];
        });
    }

    public function record(string $studentId, string $itemId, string $questionItemId, UploadedFile $recording): string
    {
        $this->asServer(function () use ($studentId, $itemId, $questionItemId): void {
            [$attempt, $item] = $this->locked($studentId, $itemId, $questionItemId);
            abort_if($item->kind !== 'speak', 404);
            if ($attempt->status !== 'IN_PROGRESS' || $item->answered_at !== null) {
                Attempts::refuse('ALREADY_ANSWERED', 'Esta pregunta ya está cerrada. Recarga la página para ver tu resultado.');
            }
        });

        return $this->audios->storeRecording($recording);
    }

    /**
     * El intento y su pregunta, con el intento bloqueado: dos respuestas a la vez se corrigen una después de otra, y se cierra una sola vez.
     *
     * @return array{stdClass, stdClass}
     */
    private function locked(string $studentId, string $itemId, string $questionItemId): array
    {
        $attempt = DB::table('submissions')->where('user_id', $studentId)->where('course_item_id', $itemId)
            ->whereIn('id', fn ($q) => $q->select('submission_id')->from('submission_items')->where('id', $questionItemId))
            ->lockForUpdate()->first(['id', 'status']);
        abort_if($attempt === null, 404);
        $item = $this->attempts->items($attempt->id)->firstWhere('id', $questionItemId);
        assert($item instanceof stdClass);

        return [$attempt, $item];
    }

    /** @return array{int, array<string, mixed>|null} turno y tablero de un juego */
    private function state(string $questionItemId): array
    {
        $row = DB::table('game_states')->where('submission_item_id', $questionItemId)->first(['turn', 'state_json']);

        return $row === null ? [0, null] : [$row->turn, json_decode($row->state_json, true, flags: JSON_THROW_ON_ERROR)];
    }

    /**
     * @param  array{response: array<string, mixed>, fraction: float|null, closed: bool, result: array<string, mixed>}  $checked
     * @param  Collection<int, stdClass>  $before  las respuestas anteriores
     * @return array<string, mixed> lo que se le muestra
     */
    private function write(string $attemptId, stdClass $item, string $studentId, array $checked, Collection $before, string $key, string $hash): array
    {
        $this->attempts->write($item, $studentId, $checked, $before, $key, $hash);
        $this->attempts->settle($attemptId);

        return $checked['result'];
    }

    /** @param list<string> $questionIds */
    private function start(string $studentId, string $courseId, string $itemId, array $questionIds, int $number): stdClass
    {
        $chosen = $this->versions($questionIds);
        abort_if($chosen === [], 404);

        $id = (string) Str::uuid7();
        $tenant = $this->context->tenantId();
        // Dos pestañas a la vez: gana una, y la otra sigue ese mismo intento
        $created = DB::table('submissions')->insertOrIgnore([
            'id' => $id, 'tenant_id' => $tenant, 'user_id' => $studentId, 'mode' => 'LESSON', 'attempt_number' => $number, 'course_id' => $courseId, 'course_item_id' => $itemId,
        ]);
        if ($created === 1) {
            $this->attempts->add($id, $studentId, $chosen);
        }

        return $this->last($studentId, $itemId) ?? abort(404);
    }

    /**
     * La versión vigente de cada una, en ese orden.
     *
     * @param  list<string>  $questionIds
     * @return list<stdClass>
     */
    private function versions(array $questionIds): array
    {
        $versions = DB::table('questions as q')->join('question_versions as v', 'v.id', '=', 'q.current_version_id')
            ->whereIn('q.id', $questionIds)->get(['q.id', 'v.id as version_id', 'v.max_points'])->keyBy('id');

        return array_values(array_filter(array_map(fn (string $id): ?stdClass => $versions->get($id), $questionIds)));
    }

    private function last(string $studentId, string $itemId): ?stdClass
    {
        return DB::table('submissions')->where('user_id', $studentId)->where('course_item_id', $itemId)
            ->orderByDesc('attempt_number')->first(['id', 'status', 'attempt_number', 'grade_percent']);
    }

    /** @return array<string, mixed> */
    private function view(string $studentId, stdClass $attempt): array
    {
        $items = $this->attempts->items($attempt->id);
        $questions = $this->attempts->questions($items, $studentId);

        return [
            'attempt' => $attempt->attempt_number,
            'finished' => $attempt->status !== 'IN_PROGRESS',
            'percent' => $attempt->grade_percent === null ? null : (float) $attempt->grade_percent,
            'questions' => array_values($items->values()->map(function (stdClass $item, int $i) use ($studentId, $questions): array {
                $shown = $questions[$i];
                $version = Attempts::version($item);
                if (Judge::isGame($version)) {
                    [$turn, $state] = $this->state($item->id);
                    // El tablero guardado como respuesta lleva lo que no se ve: al alumno le llega el suyo
                    $shown['response'] = null;
                    $shown['board'] = ['turn' => $turn, ...$this->images->linked($this->judge->play($version, $state, null, (int) $item->seed, self::milliseconds())['view'], $studentId)];
                }

                return $shown;
            })->all()),
        ];
    }

    /**
     * @param  array<string, mixed>  $result
     * @return array{result: array<string, mixed>, finished: bool, percent: float|null}
     */
    private function outcome(string $attemptId, array $result): array
    {
        $attempt = DB::table('submissions')->where('id', $attemptId)->sole(['status', 'grade_percent']);

        return ['result' => $result, 'finished' => $attempt->status !== 'IN_PROGRESS', 'percent' => $attempt->grade_percent === null ? null : (float) $attempt->grade_percent];
    }

    /**
     * @template T
     *
     * @param  \Closure(): T  $work
     * @return T
     */
    private function asServer(\Closure $work): mixed
    {
        return $this->context->elevate(fn () => DB::transaction($work));
    }

    private static function milliseconds(): int
    {
        return (int) now()->getTimestampMs();
    }
}
