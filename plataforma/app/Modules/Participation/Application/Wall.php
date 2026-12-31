<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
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
        $talk = $room->content['comments'] ?? false;
        $comments = $talk ? DB::table('item_comments')->whereIn('wall_post_id', $ids)->groupBy('wall_post_id')->selectRaw('wall_post_id, count(*) as n')->pluck('n', 'wall_post_id') : [];
        $likes = DB::table('wall_likes')->whereIn('post_id', $ids)->get(['post_id', 'author_id'])->groupBy('post_id');

        return ['text' => $room->content['text'], 'review' => $room->content['review'], 'accepts' => self::accepts($room), 'columns' => $room->content['columns'] ?? [], 'can_move' => self::moves($room), 'likes' => $room->content['social'] ?? true, 'comments' => $talk, 'open' => $room->staff || ! $room->closed, 'staff' => $room->staff, 'more' => $rows->count() > self::PAGE,
            'posts' => $shown->map(fn (stdClass $p): array => [
                'id' => $p->id, 'body' => $p->body, 'author' => $authors[$p->author_id] ?? null, 'at' => $p->created_at, 'pending' => $p->status === 'PENDING', 'files' => $files[$p->id] ?? [], 'column' => $p->column_id, 'comments' => (int) ($comments[$p->id] ?? 0),
                'likes' => $likes->get($p->id)?->count() ?? 0, 'liked' => $likes->get($p->id)?->contains('author_id', $room->personId) ?? false, 'can_delete' => $room->staff || $p->author_id === $room->personId,
            ])->values()->all()];
    }

    /** @param list<string> $fileIds */
    public function post(Room $room, string $id, string $body, array $fileIds, ?string $columnId): void
    {
        $room->requireOpen();
        if ($fileIds !== [] && self::accepts($room) === 'TEXT') {
            throw ValidationException::withMessages(['file_ids' => 'En este muro solo se escribe.']);
        }
        $columns = array_column($room->content['columns'] ?? [], 'id');
        // Sin decir cuál, la primera
        $columnId ??= $columns[0] ?? null;
        if ($columns !== [] && ! in_array($columnId, $columns, true)) {
            throw ValidationException::withMessages(['column_id' => 'Elige en qué columna va.']);
        }
        $columnId = $columns === [] ? null : $columnId;
        DB::transaction(function () use ($room, $id, $body, $fileIds, $columnId): void {
            $created = DB::table('wall_posts')->insertOrIgnore(['id' => $id, 'body' => $body, 'column_id' => $columnId, 'activity_id' => $room->itemId, 'tenant_id' => $this->context->tenantId(), 'course_id' => $room->courseId, 'author_id' => $room->personId]);
            if ($created === 1) {
                $this->files->attach($room, 'wall_post_id', $id, $fileIds, self::accepts($room) === 'PHOTOS');
            } else {
                abort_unless(DB::table('wall_posts')->where('id', $id)->where('author_id', $room->personId)->exists(), 409);
            }
        });
        $this->rooms->done($room);
    }

    /** @return 'ALL'|'PHOTOS'|'TEXT' qué se puede publicar */
    public static function accepts(Room $room): string
    {
        return $room->content['accepts'] ?? 'ALL';
    }

    /** Queda en esa columna para todos. No cambia nada más: lo que espera revisión la sigue esperando. */
    public function move(Room $room, string $postId, string $columnId): void
    {
        $room->requireOpen();
        abort_if(self::moves($room) === 'NONE', 403, 'En este muro solo mueve el docente.');
        if (! in_array($columnId, array_column($room->content['columns'] ?? [], 'id'), true)) {
            throw ValidationException::withMessages(['column_id' => 'Esa columna ya no está. Vuelve a abrir el muro.']);
        }
        // La base no deja a un alumno cambiar una publicación: lo hace el servidor, solo con la suya y solo la columna
        $moved = $this->context->elevate(fn (): int => DB::table('wall_posts')->where('activity_id', $room->itemId)->where('id', $postId)
            ->when(! $room->staff, fn (Builder $q) => $q->where('author_id', $room->personId))->update(['column_id' => $columnId]));
        abort_if($moved === 0, 404);
    }

    /** @return 'ALL'|'OWN'|'NONE' qué publicaciones puede pasar de columna quien entró */
    private static function moves(Room $room): string
    {
        return match (true) {
            count($room->content['columns'] ?? []) < 2 => 'NONE',
            $room->staff => 'ALL',
            default => ($room->content['move'] ?? 'TEACHER') === 'AUTHOR' && ! $room->closed ? 'OWN' : 'NONE',
        };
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
        abort_unless($room->content['social'] ?? true, 404);
        abort_unless(DB::table('wall_posts')->where('activity_id', $room->itemId)->where('id', $postId)->where('status', 'PUBLISHED')->exists(), 404);
        $mine = ['tenant_id' => $this->context->tenantId(), 'post_id' => $postId, 'course_id' => $room->courseId, 'author_id' => $room->personId];
        $on ? DB::table('wall_likes')->insertOrIgnore($mine) : DB::table('wall_likes')->where($mine)->delete();
    }
}
