<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

final readonly class Glossary
{
    public function __construct(private TenantContext $context, private Rooms $rooms, private PostFiles $files) {}

    /** @return array<string, mixed> */
    public function show(Room $room): array
    {
        if (! $room->content['learners_add']) {
            // Aquí solo se lee: abrirlo basta
            $this->rooms->done($room);
        }
        $rows = DB::table('glossary_entries')->where('activity_id', $room->itemId)->orderByRaw('lower(btrim(term)) collate "und-x-icu"')->limit(2000)->get();
        $authors = $this->rooms->authors($rows->pluck('author_id')->all());

        $images = $this->files->of($room, 'glossary_entry_id', $rows->pluck('id')->all());

        return ['text' => $room->content['text'], 'review' => $room->content['review'], 'categories' => $room->content['categories'] ?? [], 'staff' => $room->staff, 'can_add' => $room->staff || ($room->content['learners_add'] && ! $room->closed),
            'total' => $rows->count() < 2000 ? $rows->count() : DB::table('glossary_entries')->where('activity_id', $room->itemId)->count(),
            'entries' => $rows->map(fn (stdClass $e): array => [
                'id' => $e->id, 'term' => $e->term, 'meaning' => $e->meaning, 'category' => $e->category, 'image' => $images[$e->id][0] ?? null, 'author' => $authors[$e->author_id] ?? null, 'pending' => $e->status === 'PENDING', 'can_delete' => $room->staff || $e->author_id === $room->personId,
            ])->all()];
    }

    public function add(Room $room, string $id, string $term, string $meaning, ?string $category = null, ?string $imageId = null): void
    {
        $room->requireOpen();
        if (! $room->staff && ! $room->content['learners_add']) {
            Room::refuse('ONLY_TEACHER', 'En este glosario solo agrega palabras tu docente.');
        }
        if ($category !== null && ! in_array($category, $room->content['categories'] ?? [], true)) {
            throw ValidationException::withMessages(['category' => 'Elige una de las categorías del glosario.']);
        }
        DB::transaction(function () use ($room, $id, $term, $meaning, $category, $imageId): void {
            $created = DB::table('glossary_entries')->insertOrIgnore([
                'category' => $category, 'id' => $id, 'term' => $term, 'meaning' => $meaning, 'activity_id' => $room->itemId,
                'tenant_id' => $this->context->tenantId(), 'course_id' => $room->courseId, 'author_id' => $room->personId]);
            if ($created === 0 && ! DB::table('glossary_entries')->where('id', $id)->where('author_id', $room->personId)->exists()) {
                throw ValidationException::withMessages(['term' => 'Esa palabra ya está en el glosario o espera la revisión del docente.']);
            }
            if ($created === 1 && $imageId !== null) {
                $this->files->attach($room, 'glossary_entry_id', $id, [$imageId], onlyPhotos: true);
            }
        });
        $this->rooms->done($room);
    }

    public function approve(Room $room, string $entryId): void
    {
        $room->requireStaff();
        abort_if(DB::table('glossary_entries')->where('activity_id', $room->itemId)->where('id', $entryId)->update(['status' => 'PUBLISHED']) === 0, 404);
    }

    /** La base solo deja borrar lo propio, salvo al docente. */
    public function delete(Room $room, string $entryId): void
    {
        abort_if(DB::table('glossary_entries')->where('activity_id', $room->itemId)->where('id', $entryId)->delete() === 0, 404);
    }
}
