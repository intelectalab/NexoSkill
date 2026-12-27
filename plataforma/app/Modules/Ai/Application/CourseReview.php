<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Modules\Courses\Application\Contracts\AuthoredCourses;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Questions\Application\Contracts\WrittenQuestions;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Lo que la IA escribió para un curso, hasta que alguien lo lee: aprobado entra al curso, eliminado se pierde. */
final readonly class CourseReview
{
    public function __construct(private CourseDirectory $directory, private AuthoredCourses $courses, private WrittenQuestions $bank, private AuditTrail $audit) {}

    /** @return list<array<string, mixed>> */
    public function of(string $courseId): array
    {
        $this->directory->authorize($courseId);

        return array_values(DB::table('ai_review_items as r')->join('course_sections as s', 's.id', '=', 'r.section_id')->where('r.course_id', $courseId)->orderBy('r.position')
            ->get(['r.id', 'r.kind', 'r.title', 'r.content_json', 's.title as section'])
            ->map(function (stdClass $r): array {
                $content = json_decode($r->content_json, true, flags: JSON_THROW_ON_ERROR);

                return ['id' => $r->id, 'kind' => $r->kind, 'title' => $r->title, 'section' => $r->section, ...($r->kind === 'LESSON' ? ['text' => $content['text']]
                    : ['checked' => $content['checked'], 'questions' => array_map(fn (array $q): array => [...$q['raw'], 'doubt' => $q['doubt']], $content['questions'])])];
            })->all());
    }

    /**
     * Con lo que se haya corregido al leerlo.
     *
     * @param  array{title: string, text?: string|null, questions?: list<array<array-key, mixed>>|null}  $data
     */
    public function approve(string $id, array $data): void
    {
        DB::transaction(function () use ($id, $data): void {
            $item = $this->item($id);
            if ($item->kind === 'LESSON') {
                $this->courses->addPage($item->course_id, $item->section_id, $data['title'], $data['text'] ?? '');
            } else {
                $this->courses->addPractice($item->course_id, $item->section_id, $data['title'], $this->questions($item, $data['questions'] ?? []));
            }
            DB::table('ai_review_items')->where('id', $id)->delete();
            $this->audit->note('course.ai_approved', 'course', $item->course_id, ['name' => $data['title']]);
        });
    }

    public function discard(string $id): void
    {
        $this->item($id);
        DB::table('ai_review_items')->where('id', $id)->delete();
    }

    /**
     * @param  list<array<array-key, mixed>>  $raw
     * @return list<string>
     */
    private function questions(stdClass $item, array $raw): array
    {
        $about = json_decode($item->content_json, true, flags: JSON_THROW_ON_ERROR);
        $list = QuestionShapes::read(['questions' => $raw], CourseBrief::KINDS, count($raw));
        if ($list === [] || count($list) !== count($raw)) {
            throw ValidationException::withMessages(['questions' => 'Deja al menos una pregunta, o elimina el cuestionario.']);
        }
        $bank = $this->bank->bankOf($item->course_id);
        $wrong = [];
        foreach ($this->bank->look($bank, $list)['discarded'] as $d) {
            $wrong['questions.'.($d['number'] - 1)] = $d['message'];
        }
        $wrong === [] || throw ValidationException::withMessages($wrong);

        return array_column($this->bank->keep($bank, $list, null, $about['topic'], $about['level']), 'id');
    }

    private function item(string $id): stdClass
    {
        $item = DB::table('ai_review_items')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
        $this->directory->authorize($item->course_id);

        return $item;
    }
}
