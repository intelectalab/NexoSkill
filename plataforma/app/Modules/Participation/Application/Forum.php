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
        $mode = self::mode($room);
        $base = ['text' => $room->content['text'], 'mode' => $mode, 'attach' => $room->staff || $room->content['attach'], 'open' => $room->staff || ! $room->closed, 'staff' => $room->staff, 'complete' => $room->content['complete'] ?? 'POST', 'graded' => ($room->content['policy'] ?? 'NONE') !== 'NONE'];
        if ($this->owes($room)) {
            return [...$base, 'must_post' => true, 'more' => false, 'topics' => []];
        }
        $rows = DB::table('forum_topics')->where('activity_id', $room->itemId)->orderByDesc('is_pinned')->orderByDesc('created_at')->orderBy('id')
            ->offset(($page - 1) * self::PAGE)->limit(self::PAGE + 1)->get();
        $shown = $rows->take(self::PAGE);
        $replies = DB::table('forum_posts')->whereIn('topic_id', $shown->pluck('id'))->whereNull('hidden_at')->groupBy('topic_id')
            ->selectRaw('topic_id, count(*) as total, max(created_at) as last_at')->get()->keyBy('topic_id');
        $authors = $this->rooms->authors($shown->pluck('author_id')->all());

        return [...$base, 'must_post' => false, 'more' => $rows->count() > self::PAGE,
            'topics' => $shown->map(fn (stdClass $t): array => [
                'id' => $t->id, 'title' => $t->title, 'author' => $authors[$t->author_id] ?? null, 'at' => $t->created_at, 'pinned' => $t->is_pinned, 'locked' => $t->is_locked, 'hidden' => $t->hidden_at !== null,
                'solved' => $t->answer_id !== null, ...($mode === 'ONE' ? ['body' => $t->body] : []),
                'replies' => (int) ($replies[$t->id]->total ?? 0), 'last_at' => $replies[$t->id]->last_at ?? null,
            ])->values()->all()];
    }

    /** @return array<string, mixed> */
    public function topic(Room $room, string $topicId): array
    {
        $t = $this->find($room, $topicId);
        if ($t->author_id !== $room->personId && $this->owes($room)) {
            Room::refuse('POST_FIRST', 'Primero escribe tu aporte: después verás los de los demás.');
        }
        $replies = DB::table('forum_posts')->where('topic_id', $topicId)->orderByDesc('created_at')->orderByDesc('id')->limit(self::REPLIES)->get()->reverse();
        $authors = $this->rooms->authors([$t->author_id, ...$replies->pluck('author_id')->all()]);
        $likes = DB::table('forum_likes')->where('topic_id', $topicId)->pluck('user_id');
        $post = fn (stdClass $p): array => ['id' => $p->id, 'body' => $p->body, 'author' => $authors[$p->author_id] ?? null, 'at' => $p->created_at, 'edited' => $p->edited_at !== null,
            'hidden' => $p->hidden_at !== null, 'can_edit' => ! $room->closed && (! $t->is_locked || $room->staff) && self::editable($room, $p)];

        return [...$post($t), 'title' => $t->title, 'mode' => self::mode($room), 'answer' => $t->answer_id, 'can_solve' => self::mode($room) === 'QA' && ($room->staff || $t->author_id === $room->personId),
            'pinned' => $t->is_pinned, 'locked' => $t->is_locked, 'files' => $this->files->of($room, 'topic_id', [$topicId])[$topicId] ?? [],
            'likes' => $likes->count(), 'liked' => $likes->contains($room->personId), 'staff' => $room->staff, 'open' => $room->staff || (! $room->closed && ! $t->is_locked),
            'replies_total' => $replies->count() < self::REPLIES ? $replies->count() : DB::table('forum_posts')->where('topic_id', $topicId)->count(),
            'replies' => $replies->map($post)->values()->all()];
    }

    /**
     * El identificador lo pone el navegador: repetir la petición no publica dos veces.
     *
     * @param  list<string>  $fileIds
     */
    public function start(Room $room, string $id, ?string $title, string $body, array $fileIds): void
    {
        $room->requireOpen();
        if ($fileIds !== [] && ! $room->staff && ! $room->content['attach']) {
            throw ValidationException::withMessages(['file_ids' => 'Este foro no acepta archivos.']);
        }
        if (self::mode($room) === 'ONE') {
            $title = null;
        } elseif ($title === null) {
            throw ValidationException::withMessages(['title' => 'Escribe un título, de hasta 160 letras.']);
        }
        DB::transaction(function () use ($room, $id, $title, $body, $fileIds): void {
            if (DB::table('forum_topics')->insertOrIgnore(['id' => $id, 'title' => $title, 'body' => $body, 'activity_id' => $room->itemId, ...$this->signed($room)]) === 1) {
                $this->files->attach($room, 'topic_id', $id, $fileIds);
            } else {
                abort_unless(DB::table('forum_topics')->where('id', $id)->where('author_id', $room->personId)->exists(), 409);
            }
        });
        $this->settle($room);
    }

    public function reply(Room $room, string $topicId, string $id, string $body): void
    {
        $room->requireOpen();
        $topic = $this->find($room, $topicId);
        $this->requireUnlocked($room, $topic);
        if ($topic->author_id !== $room->personId && $this->owes($room)) {
            Room::refuse('POST_FIRST', 'Primero escribe tu aporte: después verás los de los demás.');
        }
        if (DB::table('forum_posts')->insertOrIgnore(['id' => $id, 'body' => $body, 'topic_id' => $topicId, ...$this->signed($room)]) === 0) {
            abort_unless(DB::table('forum_posts')->where('id', $id)->where('author_id', $room->personId)->exists(), 409);
        }
        $this->settle($room);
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
            ->update(['body' => $body, 'edited_at' => now(), ...($replyId === null && $title !== null && $topic->title !== null ? ['title' => $title] : [])]);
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

    /** En un foro de preguntas, la respuesta que resolvió la duda. La marca quien preguntó o su docente. */
    public function solve(Room $room, string $topicId, ?string $replyId): void
    {
        $room->requireOpen();
        abort_unless(self::mode($room) === 'QA', 404);
        $topic = $this->find($room, $topicId);
        abort_unless($room->staff || $topic->author_id === $room->personId, 403);
        $this->requireUnlocked($room, $topic);
        abort_unless($replyId === null || DB::table('forum_posts')->where('topic_id', $topicId)->where('id', $replyId)->exists(), 404);
        DB::table('forum_topics')->where('id', $topicId)->update(['answer_id' => $replyId]);
    }

    /** OPEN: cada quien abre un tema · ONE: una sola conversación · QA: preguntas y respuestas. */
    private static function mode(Room $room): string
    {
        return $room->content['mode'] ?? 'OPEN';
    }

    /** Todavía le falta escribir lo suyo para ver lo de los demás. */
    private function owes(Room $room): bool
    {
        return ($room->content['first'] ?? false) && ! $room->staff && ! $room->closed
            && ! DB::table('forum_topics')->where('activity_id', $room->itemId)->where('author_id', $room->personId)->exists();
    }

    /** Terminó cuando escribió, o cuando además le respondió a alguien, si el docente lo pide así. */
    private function settle(Room $room): void
    {
        $topics = DB::table('forum_topics')->where('activity_id', $room->itemId);
        if (($room->content['complete'] ?? 'POST') === 'BOTH' && ! ((clone $topics)->where('author_id', $room->personId)->exists()
            && DB::table('forum_posts')->where('author_id', $room->personId)->whereIn('topic_id', (clone $topics)->where('author_id', '<>', $room->personId)->select('id'))->exists())) {
            return;
        }
        $this->rooms->done($room);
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
