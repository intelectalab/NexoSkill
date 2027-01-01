<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Questions\Domain\Variants;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/**
 * Lo que comparten una actividad y un cuestionario: las preguntas entregadas, su puntaje y la revisión del docente.
 * Quien llama ya está dentro de una transacción con permiso de servidor.
 *
 * @phpstan-import-type Version from Judge
 */
final readonly class Attempts
{
    public function __construct(private TenantContext $context, private Judge $judge, private QuestionAudio $audio, private QuestionImages $images, private FileCatalog $files) {}

    /** @return Collection<int, stdClass> cada pregunta del intento, con la versión que se le entregó */
    public function items(string $attemptId): Collection
    {
        return DB::table('submission_items as i')->join('question_versions as v', 'v.id', '=', 'i.question_version_id')
            ->join('question_version_secrets as s', 's.question_version_id', '=', 'v.id')
            ->where('i.submission_id', $attemptId)->orderBy('i.position')
            ->get(['i.id', 'i.position', 'i.seed', 'i.max_points', 'i.points_obtained', 'i.draft_json', 'i.answered_at', 'v.question_id', 'v.kind', 'v.max_points as rubric', 'v.prompt_json',
                's.answer_key_json', 's.distractor_feedback_json', 's.hints_json', 's.explanation_text']);
    }

    /** @return Version la que se le entregó, con los números que le tocaron */
    public static function version(stdClass $item): array
    {
        return Variants::pick(QuestionStore::decode($item), (int) $item->seed);
    }

    /** @return array<string, mixed> la pregunta, sin la respuesta y con sus archivos enlazados para esa persona */
    public function prompt(stdClass $item, string $personId): array
    {
        return $this->images->linked($this->audio->linked($this->judge->present(self::version($item), (int) $item->seed), $personId), $personId);
    }

    /**
     * @param  array<array-key, mixed>|null  $response
     * @return array<array-key, mixed>|null con la grabación lista para oírse
     */
    public function response(?array $response, string $personId): ?array
    {
        if (is_string($response['recording'] ?? null) && Str::isUuid($response['recording'])) {
            $response['url'] = $this->files->temporaryLink($response['recording'], $personId);
        }

        return $response;
    }

    /**
     * El resultado guardado, con las imágenes de su solución enlazadas para esa persona. Se guarda sin enlaces, porque vencen.
     *
     * @param  array<string, mixed>|null  $result
     * @return array<string, mixed>|null
     */
    public function result(?array $result, string $personId): ?array
    {
        return $result === null ? null : $this->images->linked($result, $personId);
    }

    /**
     * Las preguntas de un intento. Primero sus filas y después las respuestas.
     *
     * @param  list<stdClass>  $rows
     * @param  int  $after  cuántas tiene ya
     */
    public function add(string $attemptId, string $studentId, array $rows, int $after = 0): void
    {
        DB::table('submission_items')->insert(array_map(fn (stdClass $v, int $i): array => [
            'id' => (string) Str::uuid7(), 'tenant_id' => $this->context->tenantId(), 'submission_id' => $attemptId, 'user_id' => $studentId, 'position' => $after + $i + 1,
            'question_version_id' => $v->version_id, 'seed' => random_int(1, PHP_INT_MAX), 'max_points' => $v->max_points, 'area_code' => $v->area_code ?? null,
        ], $rows, array_keys($rows)));
    }

    /**
     * Corrige una respuesta y la guarda. Repetir la petición con la misma clave devuelve lo mismo y no gasta otro intento.
     *
     * @param  stdClass  $attempt  id y status, ya bloqueado
     * @param  array<array-key, mixed>  $response
     * @param  bool  $once  sin pista ni segunda oportunidad, como en un reto
     * @return array{result: array<string, mixed>, try: int, closed: bool, repeated: bool}
     */
    public function respond(stdClass $attempt, stdClass $item, string $studentId, string $key, array $response, bool $once = false): array
    {
        $hash = hash('sha256', json_encode($response, JSON_THROW_ON_ERROR));
        $before = DB::table('submission_answers')->where('submission_item_id', $item->id)->orderBy('attempt_number')->get(['attempt_number', 'idempotency_key', 'request_hash', 'response_body', 'points_obtained']);
        $same = $before->firstWhere('idempotency_key', $key);
        if ($same !== null) {
            if ($same->request_hash !== $hash) {
                self::refuse('KEY_REUSED', 'Esa respuesta ya se envió con otros datos. Recarga la página.');
            }
            /** @var array<string, mixed> $result */
            $result = json_decode($same->response_body, true, flags: JSON_THROW_ON_ERROR);

            return ['result' => $result, 'try' => $same->attempt_number, 'closed' => $result['state'] !== 'RETRY', 'repeated' => true];
        }
        if ($attempt->status !== 'IN_PROGRESS' || $item->answered_at !== null) {
            self::refuse('ALREADY_ANSWERED', 'Esta pregunta ya está cerrada. Recarga la página para ver tu resultado.');
        }

        // Una pieza que ya se le dijo que no iba fue su primera oportunidad
        $try = $before->count() + 1 + ($before->isEmpty() && in_array(false, $this->told($item->id), true) ? 1 : 0);
        $checked = $this->judge->check(self::version($item), $response, $once ? PHP_INT_MAX : $try);
        if (isset($checked['response']['recording'])) {
            $this->audio->checkRecording($checked['response']['recording'], $studentId);
        }
        $this->write($item, $studentId, $checked, $before, $key, $hash);
        if ($checked['closed']) {
            $this->settle($attempt->id);
        }

        return ['result' => $checked['result'], 'try' => $try, 'closed' => $checked['closed'], 'repeated' => false];
    }

    /**
     * Coloca o toca una sola pieza. Se le dice una vez por pieza y solo antes de comprobar: si no, probando saldría la respuesta.
     *
     * @param  stdClass  $attempt  id y status, ya bloqueado
     * @return array{right: bool, feedback: string, hint: string}|null null: aquí no se dice cómo quedó
     */
    public function piece(stdClass $attempt, stdClass $item, string $piece, string $target): ?array
    {
        if ($attempt->status !== 'IN_PROGRESS' || $item->answered_at !== null || DB::table('submission_answers')->where('submission_item_id', $item->id)->exists()) {
            return null;
        }
        $told = $this->told($item->id);
        $said = isset($told[$piece]) ? null : $this->judge->piece(self::version($item), $piece, $target, count(array_keys($told, false, true)));
        if ($said !== null) {
            DB::table('game_states')->upsert(['tenant_id' => $this->context->tenantId(), 'submission_item_id' => $item->id, 'turn' => count($told) + 1,
                'state_json' => json_encode(['told' => $told + [$piece => $said['right']]], JSON_THROW_ON_ERROR), 'updated_at' => now()], ['tenant_id', 'submission_item_id'], ['turn', 'state_json', 'updated_at']);
        }

        return $said;
    }

    /** @return array<string, bool> las piezas de las que ya se le dijo cómo quedaron */
    private function told(string $itemId): array
    {
        return json_decode((string) DB::table('game_states')->where('submission_item_id', $itemId)->value('state_json'), true)['told'] ?? [];
    }

    /**
     * Las preguntas del intento como las ve el alumno, con lo que respondió. La solución llega solo en las cerradas.
     *
     * @param  Collection<int, stdClass>  $items
     * @return list<array<string, mixed>>
     */
    public function questions(Collection $items, string $studentId): array
    {
        $ids = $items->pluck('id')->all();
        $answers = DB::table('submission_answers')->whereIn('submission_item_id', $ids)->orderBy('attempt_number')
            ->get(['submission_item_id', 'response_json', 'response_body'])->groupBy('submission_item_id');
        $reviews = $this->reviews($ids);

        return array_values($items->map(function (stdClass $item) use ($answers, $studentId, $reviews): array {
            $last = $answers->get($item->id)?->last();

            return [
                'id' => $item->id,
                'kind' => $item->kind,
                'prompt' => $this->prompt($item, $studentId),
                'response' => $this->response($last === null ? null : json_decode($last->response_json, true, flags: JSON_THROW_ON_ERROR), $studentId),
                'result' => $this->result($last === null ? null : json_decode($last->response_body, true, flags: JSON_THROW_ON_ERROR), $studentId),
                'review' => $reviews[$item->id] ?? null,
            ];
        })->all());
    }

    public static function refuse(string $code, string $message): never
    {
        throw new HttpResponseException(new JsonResponse(['code' => $code, 'message' => $message], 409));
    }

    /**
     * Guarda una respuesta corregida y, si con ella se cierra la pregunta, su puntaje.
     *
     * @param  array{response: array<array-key, mixed>, fraction: float|null, closed: bool, result: array<string, mixed>}  $checked
     * @param  Collection<int, stdClass>  $before  las respuestas anteriores
     */
    public function write(stdClass $item, string $studentId, array $checked, Collection $before, string $key, string $hash): void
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

            return;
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
    }

    /** Pone la nota del intento si ya no falta ningún puntaje. Una actividad se cierra al responder la última pregunta. */
    public function settle(string $attemptId): void
    {
        $items = DB::table('submission_items')->where('submission_id', $attemptId)->get(['answered_at', 'points_obtained', 'max_points']);
        $attempt = DB::table('submissions')->where('id', $attemptId)->sole(['status', 'end_reason', 'finished_at']);
        if ($attempt->status === 'IN_PROGRESS' && $items->contains(fn (stdClass $i): bool => $i->answered_at === null)) {
            return;
        }

        $max = (float) $items->sum('max_points');
        // Con descuento por error, un simulacro puede quedar bajo cero: el puntaje se guarda tal cual y la nota, en cero
        $obtained = (float) $items->sum('points_obtained');
        // Con una respuesta abierta todavía no hay nota: falta el docente
        $pending = $items->contains(fn (stdClass $i): bool => $i->points_obtained === null);
        DB::table('submissions')->where('id', $attemptId)->update([
            'status' => $pending ? 'IN_REVIEW' : 'FINISHED', 'end_reason' => $attempt->end_reason ?? 'SUBMITTED', 'finished_at' => $attempt->finished_at ?? now(),
            'points_obtained' => $obtained, 'points_max' => $max, 'grade_percent' => $pending ? null : max(0, round(100 * $obtained / $max, 2)),
        ]);
    }

    /**
     * Lo que escribió el docente en las respuestas abiertas, ya publicado.
     *
     * @param  array<array-key, mixed>  $itemIds
     * @return array<string, array{points: float, max: float, comment: string|null, criteria: list<array{id: string, text: string, points: int, met: bool}>}>
     */
    public function reviews(array $itemIds): array
    {
        return DB::table('manual_reviews as r')->join('submission_items as i', 'i.id', '=', 'r.submission_item_id')->join('question_versions as v', 'v.id', '=', 'i.question_version_id')
            ->whereIn('r.submission_item_id', $itemIds)->whereNotNull('r.released_at')
            ->get(['r.submission_item_id', 'r.points_awarded', 'v.max_points', 'r.comment_text', 'r.criteria_json'])
            ->mapWithKeys(fn (stdClass $r): array => [$r->submission_item_id => [
                'points' => (float) $r->points_awarded, 'max' => (float) $r->max_points, 'comment' => $r->comment_text, 'criteria' => self::criteria($r->criteria_json),
            ]])->all();
    }

    /** @return list<array{id: string, text: string, points: int, met: bool}> */
    public static function criteria(string $json): array
    {
        /** @var list<array{id: string, text: string, points: int, met?: bool}> $criteria */
        $criteria = json_decode($json, true, flags: JSON_THROW_ON_ERROR);

        return array_map(fn (array $c): array => [...$c, 'met' => $c['met'] ?? false], $criteria);
    }
}
