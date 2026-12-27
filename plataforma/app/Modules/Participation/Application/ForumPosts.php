<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use App\Modules\Participation\Application\Contracts\ForumActivity;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use stdClass;

final readonly class ForumPosts implements ForumActivity
{
    public function posts(array $studentIds): array
    {
        $from = fn (string $table): Builder => DB::table($table)->whereIn('author_id', $studentIds)->whereNull('hidden_at')->select(['author_id', 'course_id']);
        $posts = [];
        foreach (DB::query()->fromSub($from('forum_topics')->unionAll($from('forum_posts')), 'p')->groupBy('author_id', 'course_id')->selectRaw('author_id, course_id, count(*) as n')->get() as $row) {
            $posts[$row->author_id][$row->course_id] = (int) $row->n;
        }

        return $posts;
    }

    public function written(array $items, array $studentIds): array
    {
        $written = [];
        foreach (DB::query()->fromSub(self::all($items, $studentIds), 'p')->groupBy('activity_id', 'author_id')->selectRaw('activity_id, author_id, count(*) as n, min(created_at) as at')->get() as $r) {
            $written[$r->activity_id][$r->author_id] = ['count' => (int) $r->n, 'at' => (string) $r->at];
        }

        return $written;
    }

    public function messages(string $item, string $studentId): array
    {
        return array_values(self::all([$item], [$studentId])->orderBy('created_at')->get()
            ->map(fn (stdClass $m): array => ['topic' => $m->topic, 'title' => $m->title, 'body' => $m->body, 'at' => $m->created_at, 'reply' => $m->reply])->all());
    }

    /**
     * Temas y respuestas que nadie ocultó.
     *
     * @param  list<string>  $items
     * @param  list<string>  $people
     */
    private static function all(array $items, array $people): Builder
    {
        return DB::table('forum_topics')->whereIn('activity_id', $items)->whereIn('author_id', $people)->whereNull('hidden_at')
            ->selectRaw('activity_id, author_id, id as topic, title, body, created_at, false as reply')
            ->unionAll(DB::table('forum_posts as p')->join('forum_topics as t', 't.id', '=', 'p.topic_id')->whereIn('t.activity_id', $items)->whereIn('p.author_id', $people)
                ->whereNull('p.hidden_at')->whereNull('t.hidden_at')->selectRaw('t.activity_id, p.author_id, t.id as topic, t.title, p.body, p.created_at, true as reply'));
    }
}
