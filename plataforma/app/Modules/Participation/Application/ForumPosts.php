<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use App\Modules\Participation\Application\Contracts\ForumActivity;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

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
}
