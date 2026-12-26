<?php

declare(strict_types=1);

namespace App\Modules\Scorm\Application;

use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Scorm\Application\Contracts\ScormResults;
use App\Modules\Scorm\Domain\Tracking;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

final readonly class ReadResults implements ScormResults
{
    public function __construct(private TenantContext $context, private StudentDirectory $people) {}

    public function grades(array $policies, array $studentIds): array
    {
        if ($policies === []) {
            return [];
        }
        $rows = $this->context->elevate(fn () => DB::table('scorm_attempts')->whereIn('activity_id', array_keys($policies))->whereIn('student_id', $studentIds)
            ->orderBy('number')->get(['activity_id', 'student_id', 'status', 'score_percent']));
        $grades = [];
        foreach ($rows as $a) {
            /** @var stdClass $a */
            $percent = Tracking::grade($a->status, $a->score_percent === null ? null : (float) $a->score_percent);
            $before = $grades[$a->activity_id][$a->student_id] ?? ['percent' => null, 'state' => 'OPEN'];
            if ($percent !== null && ($before['percent'] === null || $policies[$a->activity_id] === 'LAST' || $percent > $before['percent'])) {
                $before = ['percent' => $percent, 'state' => 'DONE'];
            }
            $grades[$a->activity_id][$a->student_id] = $before;
        }

        return $grades;
    }

    /**
     * Cómo le fue a cada alumno, para su docente.
     *
     * @param  list<string>  $students
     * @return list<array<string, mixed>>
     */
    public function people(string $item, array $students): array
    {
        $rows = DB::table('scorm_attempts as a')->join('scorm_packages as p', 'p.id', '=', 'a.package_id')->where('a.activity_id', $item)->whereIn('a.student_id', $students)
            ->orderBy('a.number')->get(['a.student_id', 'a.status', 'a.score_percent', 'a.seconds', 'a.seen_at', 'a.cmi_json', 'p.version'])->groupBy('student_id');
        $list = [];
        foreach ($this->people->describe($students) as $id => $who) {
            $mine = $rows->get($id);
            $last = $mine?->last();
            $list[] = ['id' => $id, 'name' => "{$who['last_name']}, {$who['first_name']}", 'attempts' => $mine?->count() ?? 0, 'status' => $last?->status, 'at' => $last?->seen_at,
                'percent' => $last === null || $last->score_percent === null ? null : (float) $last->score_percent,
                'seconds' => (int) $mine?->sum(fn (stdClass $a): int => $a->seconds + Tracking::seconds((array) json_decode($a->cmi_json, true), $a->version))];
        }
        usort($list, fn (array $a, array $b): int => strcasecmp(Str::ascii($a['name']), Str::ascii($b['name'])));

        return $list;
    }
}
