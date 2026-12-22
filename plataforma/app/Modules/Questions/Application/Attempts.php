<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Questions\Domain\Variants;
use App\Shared\Tenancy\TenantContext;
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
            ->get(['i.id', 'i.seed', 'i.max_points', 'i.points_obtained', 'i.draft_json', 'i.answered_at', 'v.kind', 'v.max_points as rubric', 'v.prompt_json',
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
     * Las preguntas de un intento. Primero sus filas y después las respuestas.
     *
     * @param  list<stdClass>  $rows
     */
    public function add(string $attemptId, string $studentId, array $rows): void
    {
        DB::table('submission_items')->insert(array_map(fn (stdClass $v, int $i): array => [
            'id' => (string) Str::uuid7(), 'tenant_id' => $this->context->tenantId(), 'submission_id' => $attemptId, 'user_id' => $studentId, 'position' => $i + 1,
            'question_version_id' => $v->version_id, 'seed' => random_int(1, PHP_INT_MAX), 'max_points' => $v->max_points,
        ], $rows, array_keys($rows)));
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
        $obtained = (float) $items->sum('points_obtained');
        // Con una respuesta abierta todavía no hay nota: falta el docente
        $pending = $items->contains(fn (stdClass $i): bool => $i->points_obtained === null);
        DB::table('submissions')->where('id', $attemptId)->update([
            'status' => $pending ? 'IN_REVIEW' : 'FINISHED', 'end_reason' => $attempt->end_reason ?? 'SUBMITTED', 'finished_at' => $attempt->finished_at ?? now(),
            'points_obtained' => $obtained, 'points_max' => $max, 'grade_percent' => $pending ? null : round(100 * $obtained / $max, 2),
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
