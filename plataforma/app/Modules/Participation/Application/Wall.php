<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Publicaciones con texto, fotos o archivos. Si el docente pidió revisar, la base las deja «por revisar» aunque se pida otra cosa. */
final readonly class Wall
{
    private const int PAGE = 20;

    public function __construct(private TenantContext $context, private Rooms $rooms, private PostFiles $files) {}

    /** @return array<string, mixed> */
    public function show(Room $room, int $page): array
    {
        // La base entrega lo publicado, lo propio y, al docente, también lo que espera revisión: eso va primero
        $rows = DB::table('wall_posts')->where('activity_id', $room->itemId)->orderByRaw("status = 'PENDING' DESC")->orderByDesc('created_at')->orderBy('id')
            ->offset(($page - 1) * self::PAGE)->limit(self::PAGE + 1)->get();
        $shown = $rows->take(self::PAGE);
        $ids = $shown->pluck('id')->all();
        $authors = $this->rooms->authors($shown->pluck('author_id')->all());
        $files = $this->files->of($room, 'wall_post_id', $ids);
        $likes = DB::table('wall_likes')->whereIn('post_id', $ids)->get(['post_id', 'author_id'])->groupBy('post_id');

        return ['text' => $room->content['text'], 'review' => $room->content['review'], 'open' => $room->staff || ! $room->closed, 'staff' => $room->staff, 'more' => $rows->count() > self::PAGE,
            'posts' => $shown->map(fn (stdClass $p): array => [
                'id' => $p->id, 'body' => $p->body, 'author' => $authors[$p->author_id] ?? null, 'at' => $p->created_at, 'pending' => $p->status === 'PENDING', 'files' => $files[$p->id] ?? [],
                'likes' => $likes->get($p->id)?->count() ?? 0, 'liked' => $likes->get($p->id)?->contains('author_id', $room->personId) ?? false, 'can_delete' => $room->staff || $p->author_id === $room->personId,
            ])->values()->all()];
    }

    /** @param list<string> $fileIds */
    public function post(Room $room, string $id, string $body, array $fileIds): void
    {
        $room->requireOpen();
        DB::transaction(function () use ($room, $id, $body, $fileIds): void {
            $created = DB::table('wall_posts')->insertOrIgnore(['id' => $id, 'body' => $body, 'activity_id' => $room->itemId, 'tenant_id' => $this->context->tenantId(), 'course_id' => $room->courseId, 'author_id' => $room->personId]);
            if ($created === 1) {
                $this->files->attach($room, 'wall_post_id', $id, $fileIds);
            } else {
                abort_unless(DB::table('wall_posts')->where('id', $id)->where('author_id', $room->personId)->exists(), 409);
            }
        });
        $this->rooms->done($room);
    }

    public function approve(Room $room, string $postId): void
    {
        $room->requireStaff();
        abort_if(DB::table('wall_posts')->where('activity_id', $room->itemId)->where('id', $postId)->update(['status' => 'PUBLISHED']) === 0, 404);
    }

    /** La base solo deja borrar lo propio, salvo al docente. */
    public function delete(Room $room, string $postId): void
    {
        abort_if(DB::table('wall_posts')->where('activity_id', $room->itemId)->where('id', $postId)->delete() === 0, 404);
    }

    public function like(Room $room, string $postId, bool $on): void
    {
        $room->requireOpen();
        abort_unless(DB::table('wall_posts')->where('activity_id', $room->itemId)->where('id', $postId)->where('status', 'PUBLISHED')->exists(), 404);
        $mine = ['tenant_id' => $this->context->tenantId(), 'post_id' => $postId, 'course_id' => $room->courseId, 'author_id' => $room->personId];
        $on ? DB::table('wall_likes')->insertOrIgnore($mine) : DB::table('wall_likes')->where($mine)->delete();
    }
}
