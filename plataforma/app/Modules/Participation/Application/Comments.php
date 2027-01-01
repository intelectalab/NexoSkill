<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Comentarios cortos bajo un elemento del curso o bajo una publicación del muro. */
final readonly class Comments
{
    private const int MOST = 300;

    public function __construct(private TenantContext $context, private Rooms $rooms) {}

    /** @return array{open: bool, total: int, comments: list<array<string, mixed>>} */
    public function show(Room $room, ?string $postId = null): array
    {
        $rows = $this->of($room, $postId)->orderByDesc('created_at')->orderByDesc('id')->limit(self::MOST)->get()->reverse();
        $authors = $this->rooms->authors($rows->pluck('author_id')->all());

        return ['open' => $room->staff || ! $room->closed, 'total' => $rows->count() < self::MOST ? $rows->count() : $this->of($room, $postId)->count(), 'comments' => array_values($rows->map(fn (stdClass $c): array => [
            'id' => $c->id, 'body' => $c->body, 'at' => $c->created_at, 'author' => $authors[$c->author_id] ?? null, 'can_delete' => $room->staff || $c->author_id === $room->personId,
        ])->all())];
    }

    public function add(Room $room, ?string $postId, string $id, string $body): void
    {
        $room->requireOpen();
        abort_unless($postId === null || DB::table('wall_posts')->where('activity_id', $room->itemId)->where('id', $postId)->where('status', 'PUBLISHED')->exists(), 404);
        $created = DB::table('item_comments')->insertOrIgnore(['id' => $id, 'tenant_id' => $this->context->tenantId(), 'course_id' => $room->courseId, 'item_id' => $room->itemId,
            'wall_post_id' => $postId, 'author_id' => $room->personId, 'body' => $body]);
        abort_unless($created === 1 || DB::table('item_comments')->where('id', $id)->where('author_id', $room->personId)->exists(), 409);
    }

    /** La base solo deja borrar lo propio, salvo al docente. */
    public function delete(Room $room, ?string $postId, string $commentId): void
    {
        abort_if($this->of($room, $postId)->where('id', $commentId)->delete() === 0, 404);
    }

    private function of(Room $room, ?string $postId): Builder
    {
        return DB::table('item_comments')->where('item_id', $room->itemId)->when($postId === null, fn (Builder $q) => $q->whereNull('wall_post_id'), fn (Builder $q) => $q->where('wall_post_id', $postId));
    }
}
