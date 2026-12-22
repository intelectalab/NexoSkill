<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Temas y respuestas. Cada quien escribe con su propio permiso: la base impide firmar por otro o fijar un tema ajeno. */
final readonly class Forum
{
    private const int PAGE = 30;

    private const int REPLIES = 500;

    private const int EDIT_MINUTES = 30;

    public function __construct(private TenantContext $context, private Rooms $rooms, private PostFiles $files) {}

    /** @return array<string, mixed> */
    public function topics(Room $room, int $page): array
    {
        $rows = DB::table('forum_topics')->where('activity_id', $room->itemId)->orderByDesc('is_pinned')->orderByDesc('created_at')->orderBy('id')
            ->offset(($page - 1) * self::PAGE)->limit(self::PAGE + 1)->get();
        $shown = $rows->take(self::PAGE);
        $replies = DB::table('forum_posts')->whereIn('topic_id', $shown->pluck('id'))->whereNull('hidden_at')->groupBy('topic_id')
            ->selectRaw('topic_id, count(*) as total, max(created_at) as last_at')->get()->keyBy('topic_id');
        $authors = $this->rooms->authors($shown->pluck('author_id')->all());

        return ['text' => $room->content['text'], 'attach' => $room->staff || $room->content['attach'], 'open' => $room->staff || ! $room->closed, 'staff' => $room->staff, 'more' => $rows->count() > self::PAGE,
            'topics' => $shown->map(fn (stdClass $t): array => [
                'id' => $t->id, 'title' => $t->title, 'author' => $authors[$t->author_id] ?? null, 'at' => $t->created_at, 'pinned' => $t->is_pinned, 'locked' => $t->is_locked, 'hidden' => $t->hidden_at !== null,
                'replies' => (int) ($replies[$t->id]->total ?? 0), 'last_at' => $replies[$t->id]->last_at ?? null,
            ])->values()->all()];
    }

    /** @return array<string, mixed> */
    public function topic(Room $room, string $topicId): array
    {
        $t = $this->find($room, $topicId);
        $replies = DB::table('forum_posts')->where('topic_id', $topicId)->orderByDesc('created_at')->orderByDesc('id')->limit(self::REPLIES)->get()->reverse();
        $authors = $this->rooms->authors([$t->author_id, ...$replies->pluck('author_id')->all()]);
        $likes = DB::table('forum_likes')->where('topic_id', $topicId)->pluck('user_id');
        $post = fn (stdClass $p): array => ['id' => $p->id, 'body' => $p->body, 'author' => $authors[$p->author_id] ?? null, 'at' => $p->created_at, 'edited' => $p->edited_at !== null,
            'hidden' => $p->hidden_at !== null, 'can_edit' => ! $room->closed && (! $t->is_locked || $room->staff) && self::editable($room, $p)];

        return [...$post($t), 'title' => $t->title, 'pinned' => $t->is_pinned, 'locked' => $t->is_locked, 'files' => $this->files->of($room, 'topic_id', [$topicId])[$topicId] ?? [],
            'likes' => $likes->count(), 'liked' => $likes->contains($room->personId), 'staff' => $room->staff, 'open' => $room->staff || (! $room->closed && ! $t->is_locked),
            'replies' => $replies->map($post)->values()->all()];
    }

    /**
     * El identificador lo pone el navegador: repetir la petición no publica dos veces.
     *
     * @param  list<string>  $fileIds
     */
    public function start(Room $room, string $id, string $title, string $body, array $fileIds): void
    {
        $room->requireOpen();
        if ($fileIds !== [] && ! $room->staff && ! $room->content['attach']) {
            throw ValidationException::withMessages(['file_ids' => 'Este foro no acepta archivos.']);
        }
        DB::transaction(function () use ($room, $id, $title, $body, $fileIds): void {
            if (DB::table('forum_topics')->insertOrIgnore(['id' => $id, 'title' => $title, 'body' => $body, 'activity_id' => $room->itemId, ...$this->signed($room)]) === 1) {
                $this->files->attach($room, 'topic_id', $id, $fileIds);
            } else {
                abort_unless(DB::table('forum_topics')->where('id', $id)->where('author_id', $room->personId)->exists(), 409);
            }
        });
        $this->rooms->done($room);
    }

    public function reply(Room $room, string $topicId, string $id, string $body): void
    {
        $room->requireOpen();
        $this->requireUnlocked($room, $this->find($room, $topicId));
        if (DB::table('forum_posts')->insertOrIgnore(['id' => $id, 'body' => $body, 'topic_id' => $topicId, ...$this->signed($room)]) === 0) {
            abort_unless(DB::table('forum_posts')->where('id', $id)->where('author_id', $room->personId)->exists(), 409);
        }
        $this->rooms->done($room);
    }

    /** Corrige lo que escribió uno mismo, durante los primeros 30 minutos. */
    public function edit(Room $room, string $topicId, ?string $replyId, string $body, ?string $title): void
    {
        $room->requireOpen();
        $topic = $this->find($room, $topicId);
        $this->requireUnlocked($room, $topic);
        $post = $replyId === null ? $topic : DB::table('forum_posts')->where('topic_id', $topicId)->where('id', $replyId)->first() ?? abort(404);
        abort_if($post->author_id !== $room->personId, 403);
        if (! self::editable($room, $post)) {
            Room::refuse('TOO_LATE', 'Ya pasaron 30 minutos: escribe otra respuesta para corregirlo.');
        }
        DB::table($replyId === null ? 'forum_topics' : 'forum_posts')->where('id', $post->id)
            ->update(['body' => $body, 'edited_at' => now(), ...($replyId === null && $title !== null ? ['title' => $title] : [])]);
    }

    /** @param array{pinned?: bool, locked?: bool, hidden?: bool} $state */
    public function moderate(Room $room, string $topicId, ?string $replyId, array $state): void
    {
        $room->requireStaff();
        $this->find($room, $topicId);
        $hidden = array_key_exists('hidden', $state) ? ['hidden_at' => $state['hidden'] ? now() : null] : [];
        if ($replyId !== null) {
            abort_if($hidden === [] || DB::table('forum_posts')->where('topic_id', $topicId)->where('id', $replyId)->update($hidden) === 0, 404);

            return;
        }
        $change = [...$hidden, ...(isset($state['pinned']) ? ['is_pinned' => $state['pinned']] : []), ...(isset($state['locked']) ? ['is_locked' => $state['locked']] : [])];
        abort_if($change === [], 422);
        DB::table('forum_topics')->where('id', $topicId)->update($change);
    }

    public function like(Room $room, string $topicId, bool $on): void
    {
        $room->requireOpen();
        $this->find($room, $topicId);
        $mine = ['tenant_id' => $this->context->tenantId(), 'topic_id' => $topicId, 'course_id' => $room->courseId, 'user_id' => $room->personId];
        $on ? DB::table('forum_likes')->insertOrIgnore($mine) : DB::table('forum_likes')->where($mine)->delete();
    }

    /** Uno oculto no existe para un alumno: la base no se lo muestra. */
    private function find(Room $room, string $topicId): stdClass
    {
        return DB::table('forum_topics')->where('activity_id', $room->itemId)->where('id', $topicId)->first() ?? abort(404);
    }

    private function requireUnlocked(Room $room, stdClass $topic): void
    {
        if ($topic->is_locked && ! $room->staff) {
            Room::refuse('TOPIC_LOCKED', 'Tu docente cerró este tema.');
        }
    }

    private static function editable(Room $room, stdClass $post): bool
    {
        return $post->author_id === $room->personId && Carbon::parse($post->created_at)->addMinutes(self::EDIT_MINUTES)->isFuture();
    }

    /** @return array<string, string|null> */
    private function signed(Room $room): array
    {
        return ['tenant_id' => $this->context->tenantId(), 'course_id' => $room->courseId, 'author_id' => $room->personId];
    }
}
