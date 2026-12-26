<?php

declare(strict_types=1);

namespace App\Modules\Practice\Application;

use App\Modules\Practice\Application\Contracts\WeakTopics;
use App\Modules\Questions\Application\Contracts\PracticeBank;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use stdClass;

final readonly class ReadWeakTopics implements WeakTopics
{
    public function __construct(private TenantContext $context, private PracticeBank $bank) {}

    public function of(string $courseId, array $studentIds): array
    {
        // Los del curso, en el orden del docente. Los del banco general no: el aviso habla de este curso
        $topics = array_map(fn (array $t): string => $t['title'], array_filter($this->bank->topics([$courseId]), fn (array $t): bool => $t['course_id'] === $courseId || in_array($courseId, $t['brought_by'], true)));
        if ($topics === [] || $studentIds === [] || ! DB::table('courses')->where('id', $courseId)->where('has_practice', true)->exists()) {
            return [];
        }
        $failed = $this->context->elevate(fn (): Collection => DB::table('skill_mastery')->whereIn('user_id', $studentIds)->whereIn('skill_id', array_keys($topics))->where('state', 'REVIEW')->get(['user_id', 'skill_id']));
        $order = array_flip(array_keys($topics));

        $weak = [];
        foreach ($failed->sortBy(fn (stdClass $r): int => $order[$r->skill_id]) as $row) {
            $weak[(string) $row->user_id] ??= $topics[$row->skill_id];
        }

        return $weak;
    }
}
