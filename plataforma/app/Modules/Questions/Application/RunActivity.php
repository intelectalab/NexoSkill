<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Files\Application\Contracts\AudioStore;
use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Questions\Application\Contracts\ActivityRunner;
use App\Modules\Questions\Domain\Variants;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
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
    public function __construct(private TenantContext $context, private Judge $judge, private QuestionAudio $audio, private QuestionImages $images, private AudioStore $audios, private FileCatalog $files) {}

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

    public function answer(string $studentId, string $itemId, string $questionItemId, string $key, array $response): array
    {
        return $this->asServer(function () use ($studentId, $itemId, $questionItemId, $key, $response): array {
            [$attempt, $item] = $this->locked($studentId, $itemId, $questionItemId);

            $hash = hash('sha256', json_encode($response, JSON_THROW_ON_ERROR));
            $before = DB::table('submission_answers')->where('submission_item_id', $item->id)->orderBy('attempt_number')->get(['idempotency_key', 'request_hash', 'response_body', 'points_obtained']);
            $same = $before->firstWhere('idempotency_key', $key);
            if ($same !== null) {
                if ($same->request_hash !== $hash) {
                    self::refuse('KEY_REUSED', 'Esa respuesta ya se envió con otros datos. Recarga la página.');
                }

                return $this->outcome($attempt->id, (array) json_decode($same->response_body, true, flags: JSON_THROW_ON_ERROR));
            }
            if ($attempt->status !== 'IN_PROGRESS' || $item->answered_at !== null) {
                self::refuse('ALREADY_ANSWERED', 'Esta pregunta ya está cerrada. Recarga la página para ver tu resultado.');
            }

            $try = $before->count() + 1;
            $checked = $this->judge->check(self::version($item), $response, $try);
            if (isset($checked['response']['recording'])) {
                $this->audio->checkRecording($checked['response']['recording'], $studentId);
            }

            return $this->outcome($attempt->id, $this->write($attempt->id, $item, $studentId, $checked, $before, $key, $hash));
        });
    }

    public function move(string $studentId, string $itemId, string $questionItemId, int $turn, array $move): array
    {
        return $this->asServer(function () use ($studentId, $itemId, $questionItemId, $turn, $move): array {
            [$attempt, $item] = $this->locked($studentId, $itemId, $questionItemId);
            $version = self::version($item);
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
                self::refuse('ALREADY_ANSWERED', 'Esta pregunta ya está cerrada. Recarga la página para ver tu resultado.');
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
        $item = $this->items($attempt->id)->firstWhere('id', $questionItemId);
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
     * Guarda una respuesta corregida y, si con ella se cierra la pregunta, su puntaje.
     *
     * @param  array{response: array<string, mixed>, fraction: float|null, closed: bool, result: array<string, mixed>}  $checked
     * @param  Collection<int, stdClass>  $before  las respuestas anteriores
     * @return array<string, mixed> lo que se le muestra
     */
    private function write(string $attemptId, stdClass $item, string $studentId, array $checked, Collection $before, string $key, string $hash): array
    {
        $points = $checked['fraction'] === null ? null : round($checked['fraction'] * (float) $item->max_points, 2);
        $tenant = $this->context->tenantId();

        DB::table('submission_answers')->insert([
            'id' => (string) Str::uuid7(), 'tenant_id' => $tenant, 'submission_item_id' => $item->id, 'user_id' => $studentId, 'attempt_number' => $before->count() + 1,
            'response_json' => json_encode($checked['response'], JSON_THROW_ON_ERROR), 'is_correct' => $checked['fraction'] === null ? null : $checked['fraction'] >= 1,
            'points_obtained' => $points, 'idempotency_key' => $key, 'request_hash' => $hash,
            'response_body' => json_encode($checked['result'], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
        ]);

        if (! $checked['closed']) {
            DB::table('submission_items')->where('id', $item->id)->update(['hints_used' => 1]);

            return $checked['result'];
        }

        // El segundo intento no baja lo que ya había logrado en el primero
        $best = $points === null ? null : max([$points, ...$before->map(fn (stdClass $a): float => (float) $a->points_obtained)->all()]);
        DB::table('submission_items')->where('id', $item->id)->update([
            'answered_at' => now(), 'points_obtained' => $best, 'is_correct' => $points === null ? null : $checked['fraction'] >= 1,
            'score_fraction' => $best === null ? null : round($best / (float) $item->max_points, 5),
        ]);
        if ($points === null) {
            DB::table('manual_reviews')->insertOrIgnore(['id' => (string) Str::uuid7(), 'tenant_id' => $tenant, 'submission_item_id' => $item->id, 'user_id' => $studentId,
                'criteria_json' => json_encode(json_decode($item->prompt_json, true, flags: JSON_THROW_ON_ERROR)['criteria'] ?? [], JSON_THROW_ON_ERROR)]);
        }
        $this->finishIfComplete($attemptId);

        return $checked['result'];
    }

    /** @param list<string> $questionIds */
    private function start(string $studentId, string $courseId, string $itemId, array $questionIds, int $number): stdClass
    {
        $versions = DB::table('questions as q')->join('question_versions as v', 'v.id', '=', 'q.current_version_id')
            ->whereIn('q.id', $questionIds)->get(['q.id', 'v.id as version_id', 'v.max_points'])->keyBy('id');
        $chosen = array_values(array_filter(array_map(fn (string $id): ?stdClass => $versions->get($id), $questionIds)));
        abort_if($chosen === [], 404);

        $id = (string) Str::uuid7();
        $tenant = $this->context->tenantId();
        // Dos pestañas a la vez: gana una, y la otra sigue ese mismo intento
        $created = DB::table('submissions')->insertOrIgnore([
            'id' => $id, 'tenant_id' => $tenant, 'user_id' => $studentId, 'mode' => 'LESSON', 'attempt_number' => $number, 'course_id' => $courseId, 'course_item_id' => $itemId,
        ]);
        if ($created === 1) {
            DB::table('submission_items')->insert(array_map(fn (stdClass $v, int $i): array => [
                'id' => (string) Str::uuid7(), 'tenant_id' => $tenant, 'submission_id' => $id, 'user_id' => $studentId, 'position' => $i + 1,
                'question_version_id' => $v->version_id, 'seed' => random_int(1, PHP_INT_MAX), 'max_points' => $v->max_points,
            ], $chosen, array_keys($chosen)));
        }

        return $this->last($studentId, $itemId) ?? abort(404);
    }

    private function last(string $studentId, string $itemId): ?stdClass
    {
        return DB::table('submissions')->where('user_id', $studentId)->where('course_item_id', $itemId)
            ->orderByDesc('attempt_number')->first(['id', 'status', 'attempt_number', 'grade_percent']);
    }

    /** @return array<string, mixed> */
    private function view(string $studentId, stdClass $attempt): array
    {
        $items = $this->items($attempt->id);
        $answers = DB::table('submission_answers')->whereIn('submission_item_id', $items->pluck('id')->all())->orderBy('attempt_number')
            ->get(['submission_item_id', 'response_json', 'response_body'])->groupBy('submission_item_id');

        return [
            'attempt' => $attempt->attempt_number,
            'finished' => $attempt->status !== 'IN_PROGRESS',
            'percent' => $attempt->grade_percent === null ? null : (float) $attempt->grade_percent,
            'questions' => array_values($items->map(function (stdClass $item) use ($answers, $studentId): array {
                $last = $answers->get($item->id)?->last();
                $version = self::version($item);
                $response = $last === null ? null : json_decode($last->response_json, true, flags: JSON_THROW_ON_ERROR);
                $shown = [
                    'id' => $item->id,
                    'kind' => $item->kind,
                    'prompt' => $this->images->linked($this->audio->linked($this->judge->present($version, (int) $item->seed), $studentId), $studentId),
                    'response' => $response,
                    'result' => $last === null ? null : json_decode($last->response_body, true, flags: JSON_THROW_ON_ERROR),
                ];
                if (isset($response['recording'])) {
                    $shown['response']['url'] = $this->files->temporaryLink($response['recording'], $studentId);
                }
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

    /** @return Collection<int, stdClass> cada pregunta del intento, con la versión que se le entregó */
    private function items(string $attemptId): Collection
    {
        return DB::table('submission_items as i')->join('question_versions as v', 'v.id', '=', 'i.question_version_id')
            ->join('question_version_secrets as s', 's.question_version_id', '=', 'v.id')
            ->where('i.submission_id', $attemptId)->orderBy('i.position')
            ->get(['i.id', 'i.seed', 'i.max_points', 'i.answered_at', 'v.kind', 'v.prompt_json', 's.answer_key_json', 's.distractor_feedback_json', 's.hints_json', 's.explanation_text']);
    }

    /** @return Version la que se le entregó, con los números que le tocaron */
    private static function version(stdClass $item): array
    {
        return Variants::pick(QuestionStore::decode($item), (int) $item->seed);
    }

    private function finishIfComplete(string $attemptId): void
    {
        $items = DB::table('submission_items')->where('submission_id', $attemptId)->get(['answered_at', 'points_obtained', 'max_points']);
        if ($items->contains(fn (stdClass $i): bool => $i->answered_at === null)) {
            return;
        }

        $max = (float) $items->sum('max_points');
        $obtained = (float) $items->sum('points_obtained');
        // Con una respuesta abierta todavía no hay nota: falta el docente
        $pending = $items->contains(fn (stdClass $i): bool => $i->points_obtained === null);
        DB::table('submissions')->where('id', $attemptId)->update([
            'status' => $pending ? 'IN_REVIEW' : 'FINISHED', 'end_reason' => 'SUBMITTED', 'finished_at' => now(),
            'points_obtained' => $obtained, 'points_max' => $max, 'grade_percent' => $pending ? null : round(100 * $obtained / $max, 2),
        ]);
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

    private static function refuse(string $code, string $message): never
    {
        throw new HttpResponseException(new JsonResponse(['code' => $code, 'message' => $message], 409));
    }
}
