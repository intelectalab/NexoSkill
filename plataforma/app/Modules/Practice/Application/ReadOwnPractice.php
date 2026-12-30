<?php

declare(strict_types=1);

namespace App\Modules\Practice\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Practice\Application\Contracts\OwnPractice;
use App\Modules\Questions\Application\Contracts\PracticeBank;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;

final readonly class ReadOwnPractice implements OwnPractice
{
    public function __construct(private TenantContext $context, private CourseDirectory $courses, private PracticeBank $bank, private ErrorNotebook $errors) {}

    public function failed(string $studentId, string $questionItemId): ?array
    {
        $question = $this->context->elevate(fn (): mixed => DB::table('submission_items as i')->join('submissions as s', 's.id', '=', 'i.submission_id')->join('question_versions as v', 'v.id', '=', 'i.question_version_id')
            ->where('i.id', $questionItemId)->where('i.user_id', $studentId)->whereNotNull('i.answered_at')->whereIn('s.mode', ['PRACTICE', 'ERROR_DRILL'])->value('v.question_id'));
        $about = is_string($question) ? ($this->bank->usable([$question], array_keys($this->mine($studentId)))[$question] ?? null) : null;
        if ($about === null) {
            return null;
        }
        $answered = $this->bank->answered($studentId, $questionItemId);
        if (! in_array($answered['result']['state'] ?? null, ['WRONG', 'PARTIAL'], true)) {
            return null;
        }

        return ['topic' => $about['topic'], 'level' => $about['level'], 'prompt' => $answered['prompt'], 'response' => $answered['response'], 'explanation' => (string) ($answered['result']['explanation'] ?? '')];
    }

    public function topic(string $studentId, string $topicId): ?array
    {
        $courses = array_map(strval(...), array_keys($this->mine($studentId)));
        $all = $this->bank->topics($courses);
        $topic = $all[$topicId] ?? null;
        if ($topic === null) {
            return null;
        }
        /** @var array<int, string> $states */
        $states = DB::table('skill_mastery')->where('user_id', $studentId)->where('skill_id', $topicId)->pluck('state', 'level')->all();

        return [
            'title' => $topic['title'], 'unit' => $topic['unit'], 'concept' => $this->bank->concept($topicId),
            'course_id' => in_array($topic['course_id'], $courses, true) ? $topic['course_id'] : (array_values(array_intersect($courses, $topic['brought_by']))[0] ?? null),
            'before' => array_values(array_filter(array_map(fn (string $id): string => $all[$id]['title'] ?? '', $topic['before']))),
            'levels' => array_combine($topic['levels'], array_map(fn (int $l): string => $states[$l] ?? 'NONE', $topic['levels'])),
        ];
    }

    public function weak(string $studentId, ?string $courseId, int $most): array
    {
        $courses = array_map(strval(...), array_keys($this->mine($studentId)));
        if ($courseId !== null && ! in_array($courseId, $courses, true)) {
            return [];
        }
        $list = collect($this->errors->list($studentId, $courseId === null ? $courses : [$courseId], $courseId !== null));

        return array_values($list->sortByDesc('times')->take($most)->map(fn (array $e): array => ['topic' => $e['topic'], 'level' => $e['level'], 'stem' => $e['stem'], 'times' => $e['times']])->all());
    }

    /** @return array<string, string> sus cursos que hoy están abiertos para practicar */
    private function mine(string $studentId): array
    {
        return $this->courses->attended($studentId, 'practice');
    }
}
