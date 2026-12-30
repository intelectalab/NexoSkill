<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Questions\Domain\KindCatalog;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Las preguntas que se pueden practicar: publicadas, que se corrigen solas y que no sirven para evaluar. */
final readonly class PracticeQuestions
{
    public function __construct(private CourseDirectory $courses, private ChildClassrooms $classrooms) {}

    /**
     * Cuántas hay, por tema y nivel.
     *
     * @param  list<string>|null  $courseIds
     * @return array<string, array{id: string, unit: string, title: string, path: string, course_id: string|null, counts: array<int, int>}>
     */
    public function topics(?array $courseIds, bool $exam = false): array
    {
        $counts = $this->query($courseIds, $exam)->groupBy('t.id', 'q.complexity_level')->selectRaw('t.id, q.complexity_level as level, count(*) as n')->get()->groupBy('id');

        return DB::table('skills as t')->join('question_banks as b', 'b.id', '=', 't.bank_id')->whereIn('t.id', $counts->keys()->all())
            ->orderBy('t.unit_title')->orderBy('t.order_index')->orderBy('t.title')->get(['t.id', 't.unit_title', 't.title', 'b.course_id', DB::raw(Banks::PATH)])
            ->mapWithKeys(fn (stdClass $t): array => [$t->id => [
                'id' => $t->id, 'unit' => $t->unit_title, 'title' => $t->title, 'path' => $t->path, 'course_id' => $t->course_id,
                'counts' => $counts->get($t->id)?->mapWithKeys(fn (stdClass $c): array => [(int) $c->level => (int) $c->n])->all() ?? [],
            ]])->all();
    }

    /**
     * Cuántas no se pueden practicar solo porque no tienen nivel.
     *
     * @param  list<string>|null  $courseIds
     */
    public function withoutLevel(?array $courseIds): int
    {
        return $this->query($courseIds, exam: true)->where('q.exam_only', false)->whereNull('q.complexity_level')->count();
    }

    /**
     * Las que practica quien está en esos cursos. Del banco general, solo lo que sus docentes trajeron o mandaron
     * practicar y las categorías abiertas: lo demás puede ser de un examen.
     *
     * @param  list<string>  $courseIds
     */
    public function forStudent(array $courseIds): Builder
    {
        return $this->query($courseIds)->where(fn (Builder $q) => $q->whereIn('b.course_id', $courseIds)
            ->orWhereIn('q.id', DB::table('course_bank_questions')->whereIn('course_id', $courseIds)->select('question_id'))
            ->orWhereIn('t.id', array_keys($this->courses->practiceTopics($courseIds)))
            ->when($this->opens($courseIds), fn (Builder $w) => $w->orWhere(fn (Builder $o) => $o->whereNull('b.course_id')->where('t.practice_open', true))));
    }

    /**
     * En kinder nadie busca temas: allí se juega.
     *
     * @param  list<string>  $courseIds
     */
    private function opens(array $courseIds): bool
    {
        return self::canOpen() && ($courseIds === [] || count($this->classrooms->kinderOf($courseIds)) < count($courseIds));
    }

    /** ¿Esta institución puede abrir categorías para practicar? */
    public static function canOpen(): bool
    {
        return DB::table('tenant_settings')->value('level') !== 'KINDER';
    }

    /**
     * Las del banco general y las de esos cursos. Para practicar hace falta el nivel; en un simulacro, no.
     *
     * @param  list<string>|null  $courseIds  null: las de todos los cursos
     * @param  bool  $exam  para un simulacro: también las reservadas para evaluar
     */
    public function query(?array $courseIds, bool $exam = false): Builder
    {
        return DB::table('questions as q')->join('skills as t', 't.id', '=', 'q.skill_id')->join('question_banks as b', 'b.id', '=', 't.bank_id')
            ->join('question_versions as v', 'v.id', '=', 'q.current_version_id')
            ->where('q.status', 'PUBLISHED')->where('t.status', 'ACTIVE')->when(! $exam, fn (Builder $q) => $q->where('q.exam_only', false)->whereNotNull('q.complexity_level'))
            ->whereIn('v.kind', KindCatalog::practicable())
            ->whereNotIn('q.id', $this->courses->quizQuestions())
            ->when($courseIds !== null, fn (Builder $q) => $q->where(fn (Builder $w) => $w->whereNull('b.course_id')->orWhereIn('b.course_id', $courseIds)));
    }
}
