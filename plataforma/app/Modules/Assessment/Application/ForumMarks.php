<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application;

use App\Modules\Participation\Application\Contracts\ForumActivity;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use stdClass;

/** La nota de cada alumno en los foros que la llevan. */
final readonly class ForumMarks
{
    public function __construct(private TenantContext $context, private ForumActivity $forum) {}

    /**
     * @param  list<string>  $items
     * @param  list<string>  $studentIds
     * @return array<string, array<string, array{percent: float|null, state: string}>> por foro y alumno. Quien no escribió ni tiene nota no aparece
     */
    public function of(array $items, array $studentIds): array
    {
        if ($items === []) {
            return [];
        }

        return $this->context->elevate(function () use ($items, $studentIds): array {
            $marks = [];
            foreach ($this->forum->written($items, $studentIds) as $item => $people) {
                $marks[$item] = array_map(fn (): array => ['percent' => null, 'state' => 'REVIEW'], $people);
            }
            foreach (DB::table('forum_grades')->whereIn('activity_id', $items)->whereIn('student_id', $studentIds)->get(['activity_id', 'student_id', 'percent']) as $r) {
                /** @var stdClass $r */
                $marks[$r->activity_id][$r->student_id] = ['percent' => (float) $r->percent, 'state' => 'DONE'];
            }

            return $marks;
        });
    }
}
