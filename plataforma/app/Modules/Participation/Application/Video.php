<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Questions\Application\Contracts\ActivityRunner;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;

/**
 * Un video con pausas. Sus preguntas las entrega y corrige el mismo motor que una actividad: la respuesta correcta
 * no llega al navegador hasta que la pregunta se cierra.
 *
 * @phpstan-type Pause array{id: string, at: int, kind: string, question_id: string|null, text: string, required: bool, rewind: int|null}
 */
final readonly class Video
{
    public function __construct(private TenantContext $context, private Rooms $rooms, private ActivityRunner $runner, private FileCatalog $files) {}

    /** @return array<string, mixed> */
    public function show(Room $room): array
    {
        $questions = $this->runner->gather($room->personId, $room->courseId, $room->itemId, array_values(array_filter(array_column($room->content['pauses'], 'question_id'))));
        $seen = DB::table('video_progress')->where('activity_id', $room->itemId)->where('user_id', $room->personId)->first();

        $source = $room->content['source'];
        if (($room->content['file_id'] ?? null) !== null) {
            // El enlace dura lo que una clase larga y solo le sirve a esta persona
            $source = [...$source, 'ref' => $this->files->pictureLink($room->content['file_id'], $room->personId), 'own' => true];
        }

        $needed = $this->rooms->needed($room);

        return ['text' => $room->content['text'], 'pass' => $needed === null ? null : ['needed' => $needed, 'got' => $this->runner->best($room->personId, [$room->itemId])[$room->itemId] ?? null], 'source' => $source, 'no_skip' => $room->content['no_skip'], 'captions' => $room->content['captions'] ?? null, 'min' => $room->content['min'] ?? null, 'open' => ! $room->closed,
            'last' => $seen->last_second ?? 0, 'max' => $seen->max_second ?? 0, 'ended' => ($seen->ended_at ?? null) !== null,
            'pauses' => array_map(fn (array $p): array => ['id' => $p['id'], 'at' => $p['at'], 'kind' => $p['kind'], 'text' => $p['text'], 'required' => $p['required'], 'rewind' => $p['rewind'],
                'question' => $questions[$p['question_id'] ?? ''] ?? null], $this->pauses($room))];
    }

    /**
     * @param  array<array-key, mixed>  $response
     * @return array{result: array<string, mixed>, done: bool}
     */
    public function answer(Room $room, string $pauseId, string $key, array $response): array
    {
        [$pause, $itemId] = $this->question($room, $pauseId);
        // En orden: no se salta una obligatoria llamando a la siguiente
        if (($first = $this->firstPending($room)) !== null && $first['at'] < $pause['at']) {
            Room::refuse('PAUSE_PENDING', 'Primero responde la pregunta anterior del video.');
        }
        $result = $this->runner->answer($room->personId, $room->itemId, $itemId, $key, $response)['result'];

        return ['result' => $result, 'done' => $this->settle($room)];
    }

    public function record(Room $room, string $pauseId, UploadedFile $recording): string
    {
        return $this->runner->record($room->personId, $room->itemId, $this->question($room, $pauseId)[1], $recording);
    }

    /** Hasta dónde llegó, según el navegador. Nunca más allá de una pregunta obligatoria sin responder. */
    public function advance(Room $room, int $second, bool $ended): bool
    {
        $pending = $this->firstPending($room);
        $second = $pending === null ? $second : min($second, $pending['at']);
        $ended = $ended && $pending === null;
        $now = now();
        $this->context->elevate(fn () => DB::table('video_progress')->upsert([
            'tenant_id' => $this->context->tenantId(), 'user_id' => $room->personId, 'activity_id' => $room->itemId, 'course_id' => $room->courseId,
            // Al terminar, la próxima vez empieza desde el principio
            'last_second' => $ended ? 0 : $second, 'max_second' => $second, 'ended_at' => $ended ? $now : null, 'updated_at' => $now,
        ], ['tenant_id', 'user_id', 'activity_id'], ['last_second', 'updated_at',
            'max_second' => DB::raw('greatest(video_progress.max_second, excluded.max_second)'), 'ended_at' => DB::raw('coalesce(video_progress.ended_at, excluded.ended_at)')]));

        return $this->settle($room);
    }

    /** Se termina al llegar al final, o al mínimo que pidió el docente, con las obligatorias respondidas. */
    private function settle(Room $room): bool
    {
        $seen = DB::table('video_progress')->where('activity_id', $room->itemId)->where('user_id', $room->personId)->first(['max_second', 'ended_at']);
        [$min, $duration] = [$room->content['min'] ?? null, $room->content['duration'] ?? null];
        $enough = $seen !== null && ($seen->ended_at !== null || ($min !== null && $duration !== null && $seen->max_second * 100 >= $duration * $min));

        return $enough && $this->firstPending($room) === null && $this->rooms->done($room);
    }

    /**
     * Otra vez las preguntas, a quien no llegó a la nota que se pide.
     *
     * @return array<string, mixed>
     */
    public function again(Room $room): array
    {
        $room->requireOpen();
        $got = $this->runner->best($room->personId, [$room->itemId])[$room->itemId] ?? null;
        $needed = $this->rooms->needed($room);
        if ($needed !== null && $got !== null && $got < $needed) {
            $this->runner->again($room->personId, $room->courseId, $room->itemId, array_values(array_filter(array_column($room->content['pauses'], 'question_id'))));
            // Empieza desde el principio: las preguntas vuelven a salir en su momento
            $this->context->elevate(fn () => DB::table('video_progress')->where('activity_id', $room->itemId)->where('user_id', $room->personId)->update(['last_second' => 0, 'updated_at' => now()]));
        }

        return $this->show($room);
    }

    /** @return array{Pause, string} la pausa y su pregunta en el intento del alumno */
    private function question(Room $room, string $pauseId): array
    {
        $room->requireOpen();
        $pause = array_find($this->pauses($room), fn (array $p): bool => $p['id'] === $pauseId);
        abort_if($pause === null || $pause['question_id'] === null, 404);

        return [$pause, $this->runner->gather($room->personId, $room->courseId, $room->itemId, [$pause['question_id']])[$pause['question_id']]['id'] ?? abort(404)];
    }

    /** @return Pause|null */
    private function firstPending(Room $room): ?array
    {
        $closed = $this->runner->answered($room->personId, $room->itemId);

        return array_find($this->pauses($room), fn (array $p): bool => $p['required'] && ! in_array($p['question_id'], $closed, true));
    }

    /** @return list<Pause> en orden */
    private function pauses(Room $room): array
    {
        /** @var list<Pause> */
        return $room->content['pauses'];
    }
}
