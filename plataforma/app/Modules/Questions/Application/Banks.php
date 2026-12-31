<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Billing\Application\Contracts\Plan;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use LogicException;
use stdClass;

/**
 * El banco general y el de cada curso, con sus categorías (en el código, «skills» o temas). Reglas de quién toca qué:
 * el de un curso, sus docentes; en el general todos agregan, y cada cosa la cambia quien la creó o el administrador.
 */
final readonly class Banks
{
    /** Cuántas categorías caben una dentro de otra. */
    public const int DEPTH = 6;

    /** Donde queda una pregunta guardada sin elegir categoría. */
    public const string NONE = 'Sin categoría';

    /** El camino completo de una categoría dentro de otra consulta, donde se llama «t». */
    public const string PATH = "(with recursive a(parent_id, path) as (select t.parent_id, t.title::text union all select s.parent_id, s.title || ' › ' || a.path from skills s join a on s.id = a.parent_id) select path from a where parent_id is null) as path";

    public function __construct(private TenantContext $context, private CurrentPerson $person, private CourseDirectory $courses, private Plan $plan) {}

    /** El banco general o el de un curso. Se crea la primera vez que hace falta. */
    public function idFor(?string $courseId): string
    {
        if ($courseId !== null) {
            $this->courses->authorize($courseId);
        }
        $find = fn (): ?string => DB::table('question_banks')->where('course_id', $courseId)->value('id');

        if (($id = $find()) !== null) {
            return $id;
        }
        // Dos docentes que lo abren a la vez: la base deja pasar a uno solo
        DB::table('question_banks')->insertOrIgnore([
            'id' => (string) Str::uuid7(), 'tenant_id' => $this->context->tenantId(), 'course_id' => $courseId,
            'title' => $courseId === null ? 'Banco general' : 'Banco del curso', 'status' => 'PUBLISHED',
        ]);

        return (string) $find();
    }

    /** @return string|null el curso del banco, o null si es el general. Se detiene si no existe o no puede entrar */
    public function authorize(string $bankId): ?string
    {
        $bank = DB::table('question_banks')->where('id', $bankId)->first(['course_id']);
        abort_if($bank === null, 404);
        if ($bank->course_id !== null) {
            $this->courses->authorize($bank->course_id);
        }

        return $bank->course_id;
    }

    /**
     * Quien enseña y además estudia no ve, con su respuesta, lo que le pueden tomar en los cursos que estudia. Las que escribió, sí.
     *
     * @param  Builder  $query  con la pregunta como «q»
     */
    public function withoutTheirExams(Builder $query): Builder
    {
        $exams = $this->person->isAdministrator() ? null : $this->courses->examsOf($this->person->id());
        if ($exams === null || ($exams['questions'] === [] && $exams['topics'] === [])) {
            return $query;
        }

        return $query->where(fn (Builder $w) => $w->where('q.created_by', $this->person->id())
            ->orWhere(fn (Builder $o) => $o->whereNotIn('q.id', $exams['questions'])->whereNotIn('q.skill_id', $this->branch($exams['topics']))));
    }

    /** ¿Puede cambiar algo de este banco que creó otra persona? */
    public function canChange(?string $courseId, ?string $author): bool
    {
        return $courseId !== null || $this->person->isAdministrator() || $author === $this->person->id();
    }

    /** @return array<string, mixed> */
    public function show(string $bankId): array
    {
        $course = $this->authorize($bankId);
        $topics = $this->tree($bankId);
        $before = DB::table('skill_prerequisites')->whereIn('skill_id', array_column($topics, 'id'))->get(['skill_id', 'prerequisite_skill_id'])->groupBy('skill_id');
        // Las de un curso ya son de quienes están en él: solo se abren las del banco general
        $canOpen = $course === null && PracticeQuestions::canOpen();
        $open = $canOpen ? DB::table('skills')->where('bank_id', $bankId)->where('practice_open', true)->pluck('id')->flip() : collect();
        $tested = $canOpen ? $this->tested($bankId) : [];
        // Sin nivel no hay práctica: suele pasar con lo que se trajo de otro lado
        $unlevelled = $canOpen ? DB::table('questions as q')->join('skills as t', 't.id', '=', 'q.skill_id')->where('t.bank_id', $bankId)->where('q.status', 'PUBLISHED')->whereNull('q.complexity_level')
            ->groupBy('q.skill_id')->selectRaw('q.skill_id, count(*) as n')->pluck('n', 'skill_id') : collect();

        return [
            'id' => $bankId,
            'course_id' => $course,
            // Si el plan no lo trae, se dice antes de intentarlo
            'can_export' => $this->plan->allows('EXPORT'),
            // Los archivos que esta persona subió y todavía no guarda
            'readings' => DB::table('question_readings')->where('bank_id', $bankId)->where('user_id', $this->context->userId())->count(),
            // Lo último que trajo, para poder deshacerlo
            'imports' => DB::table('question_imports as i')->where('i.bank_id', $bankId)->where('i.user_id', $this->context->userId())->where('i.created_at', '>', now()->subDays(30))->orderByDesc('i.created_at')->limit(5)
                ->get(['i.id', 'i.name', 'i.created_at', DB::raw('(select count(*) from questions q where q.tenant_id = i.tenant_id and q.import_id = i.id) as questions')])
                ->map(fn (stdClass $i): array => ['id' => $i->id, 'name' => $i->name, 'at' => $i->created_at, 'questions' => (int) $i->questions])->where('questions', '>', 0)->values()->all(),
            'can_open' => $canOpen,
            'topics' => array_map(fn (array $t): array => [
                ...array_diff_key($t, ['created_by' => true]),
                'before' => $before->get($t['id'])?->pluck('prerequisite_skill_id')->values()->all() ?? [],
                'can_change' => $this->canChange($course, $t['created_by']),
                ...($canOpen ? ['practice_open' => $open->has($t['id']), 'tested' => $tested[$t['id']] ?? 0, 'no_level' => (int) ($unlevelled[$t['id']] ?? 0)] : []),
            ], $topics),
        ];
    }

    /**
     * Abre o cierra una categoría del banco general para practicar sin estar en un curso, con las que tiene dentro y esta
     * persona puede cambiar. No se hereda después: una nueva nace cerrada, y cada una se cambia aparte.
     */
    public function openForPractice(string $topicId, bool $open): void
    {
        $general = DB::table('skills as t')->join('question_banks as b', 'b.id', '=', 't.bank_id')->where('t.id', $topicId)->whereNull('b.course_id')->exists();
        abort_unless($general && PracticeQuestions::canOpen(), 409, 'Solo se abren para practicar las categorías del banco general.');
        $mine = array_filter(DB::table('skills')->whereIn('id', $this->branch([$topicId]))->pluck('created_by', 'id')->all(), fn (?string $author): bool => $this->canChange(null, $author));
        DB::table('skills')->whereIn('id', array_keys($mine))->update(['practice_open' => $open]);
    }

    /** @return array<string, int> por categoría, cuántas preguntas suyas están en un cuestionario con nota o pueden salir en un simulacro */
    private function tested(string $bankId): array
    {
        return DB::table('questions as q')->join('skills as t', 't.id', '=', 'q.skill_id')->where('t.bank_id', $bankId)->where('q.status', 'PUBLISHED')
            ->where(fn (Builder $w) => $w->whereIn('q.id', $this->courses->quizQuestions())
                ->orWhereIn('q.id', DB::table('mock_area_questions')->select('question_id'))
                ->orWhereIn('q.skill_id', DB::table('mock_area_topics')->select('skill_id')))
            ->groupBy('q.skill_id')->selectRaw('q.skill_id, count(*) as n')->pluck('n', 'skill_id')->map(fn (mixed $n): int => (int) $n)->all();
    }

    /**
     * Las categorías en el orden en que se leen: cada madre y, debajo, las suyas.
     *
     * @return list<array{id: string, parent: string|null, unit: string, title: string, path: string, depth: int, concept: string, questions: int, all: int, created_by: string|null}>
     */
    public function tree(string $bankId): array
    {
        $rows = DB::table('skills')->where('bank_id', $bankId)->where('status', 'ACTIVE')->orderBy('order_index')->orderBy('title')
            ->get(['id', 'parent_id', 'unit_title', 'title', 'concept_text', 'created_by',
                DB::raw("(select count(*) from questions q where q.tenant_id = skills.tenant_id and q.skill_id = skills.id and q.status <> 'ARCHIVED') as questions")]);
        $ids = array_fill_keys($rows->pluck('id')->all(), true);
        $children = $rows->groupBy(fn (stdClass $t): string => $t->parent_id !== null && isset($ids[$t->parent_id]) ? $t->parent_id : '');
        $out = [];
        $walk = function (string $of, string $path, int $depth) use (&$walk, &$out, $children): int {
            $sum = 0;
            foreach ($children->get($of) ?? [] as $t) {
                $at = count($out);
                $here = $path === '' ? $t->title : "$path › {$t->title}";
                $out[] = ['id' => $t->id, 'parent' => $t->parent_id, 'unit' => $t->unit_title, 'title' => $t->title, 'path' => $here, 'depth' => $depth,
                    'concept' => $t->concept_text, 'questions' => (int) $t->questions, 'all' => 0, 'created_by' => $t->created_by];
                $sum += $out[$at]['all'] = (int) $t->questions + $walk($t->id, $here, $depth + 1);
            }

            return $sum;
        };
        $walk('', '', 0);

        /** @var list<array{id: string, parent: string|null, unit: string, title: string, path: string, depth: int, concept: string, questions: int, all: int, created_by: string|null}> */
        return $out;
    }

    /**
     * Estas categorías y todas las que tienen dentro.
     *
     * @param  list<string>  $ids
     * @return list<string>
     */
    public function branch(array $ids): array
    {
        if ($ids === []) {
            return [];
        }
        $marks = implode(',', array_fill(0, count($ids), '?::uuid'));

        return array_column(DB::select("with recursive b(id) as (select unnest(array[$marks]) union select s.id from skills s join b on b.id = s.parent_id) select id from b", $ids), 'id');
    }

    /**
     * La categoría que está en ese camino. La crea, con las que falten hasta ella.
     *
     * @param  list<string>  $path
     */
    public function place(string $bankId, array $path, ?string $importId = null, ?string $owner = null): string
    {
        $parent = null;
        foreach (array_slice($path, 0, self::DEPTH) as $title) {
            $title = Str::limit(Str::squish($title), 150, '');
            $parent = DB::table('skills')->where('bank_id', $bankId)->where('parent_id', $parent)->where('title', $title)->value('id')
                ?? $this->add($bankId, $parent, $title, '', $importId, $owner);
        }

        return $parent ?? throw new LogicException('Falta el nombre de la categoría.');
    }

    /**
     * Con «parent» se dice dentro de cuál va; con «unit», el nombre de la madre, que se crea si falta.
     *
     * @param  array<string, mixed>  $data
     */
    public function saveTopic(string $bankId, ?string $topicId, array $data): string
    {
        $inBank = fn () => Rule::exists('skills', 'id')->where('bank_id', $bankId)->where('status', 'ACTIVE');
        $clean = validator($data, [
            'unit' => ['nullable', 'string', 'max:150'],
            'parent' => ['nullable', 'uuid', $inBank()],
            'title' => ['required', 'string', 'max:150'],
            'concept' => ['nullable', 'string', 'max:10000'],
            'before' => ['array', 'max:10'],
            'before.*' => ['uuid', 'distinct', $inBank()],
        ], [
            'unit.*' => 'El nombre admite hasta 150 letras.',
            'parent.*' => 'Esa categoría ya no está. Elige otra.',
            'title.*' => 'Escribe el nombre de la categoría, de hasta 150 letras.',
            'concept.*' => 'La explicación admite hasta 10 000 letras.',
            'before.*' => 'Elige categorías de este mismo banco, hasta 10.',
        ])->validate();
        $title = Str::squish($clean['title']);
        $concept = trim((string) ($clean['concept'] ?? ''));
        $before = array_values($clean['before'] ?? []);

        return DB::transaction(function () use ($bankId, $topicId, $clean, $title, $concept, $before): string {
            // Dos cambios a la vez podrían cerrar un círculo entre los dos: van de a uno por banco
            DB::table('question_banks')->where('id', $bankId)->lockForUpdate()->value('id');

            $unit = Str::squish((string) ($clean['unit'] ?? ''));
            $parent = $clean['parent'] ?? ($unit === '' || $unit === $title ? null : $this->place($bankId, [$unit]));
            if (DB::table('skills')->where('bank_id', $bankId)->where('parent_id', $parent)->where('title', $title)->when($topicId !== null, fn ($q) => $q->where('id', '<>', $topicId))->exists()) {
                throw ValidationException::withMessages(['title' => 'Ya hay una categoría con ese nombre en ese lugar.']);
            }
            if ($topicId === null) {
                $id = $this->add($bankId, $parent, $title, $concept);
            } else {
                $id = $topicId;
                $this->move($id, $parent);
                DB::table('skills')->where('id', $id)->update(['title' => $title, 'concept_text' => $concept]);
                $this->sameRoot($bankId);
            }

            if ($before !== [] && $this->needs($before, $id)) {
                throw ValidationException::withMessages(['before' => 'Esa condición forma un círculo: una de esas categorías ya necesita esta.']);
            }
            DB::table('skill_prerequisites')->where('skill_id', $id)->delete();
            DB::table('skill_prerequisites')->insert(array_map(fn (string $b): array => ['tenant_id' => $this->context->tenantId(), 'skill_id' => $id, 'prerequisite_skill_id' => $b], $before));

            return $id;
        });
    }

    private function add(string $bankId, ?string $parent, string $title, string $concept, ?string $importId = null, ?string $owner = null): string
    {
        $above = $parent === null ? [] : $this->above($parent);
        if (count($above) >= self::DEPTH) {
            throw ValidationException::withMessages(['parent' => 'Van hasta '.self::DEPTH.' categorías una dentro de otra.']);
        }
        $id = (string) Str::uuid7();
        DB::table('skills')->insert(['id' => $id, 'tenant_id' => $this->context->tenantId(), 'bank_id' => $bankId, 'parent_id' => $parent, 'title' => $title, 'concept_text' => $concept,
            'unit_title' => $above === [] ? $title : end($above)->title, 'created_by' => $owner ?? $this->person->id(), 'import_id' => $importId,
            'order_index' => (int) DB::table('skills')->where('bank_id', $bankId)->max('order_index') + 1]);

        return $id;
    }

    /** La lleva, con todo lo suyo, dentro de otra. */
    private function move(string $id, ?string $parent): void
    {
        if ($parent !== null && in_array($parent, $this->branch([$id]), true)) {
            throw ValidationException::withMessages(['parent' => 'No puede ir dentro de sí misma.']);
        }
        $deep = (int) DB::scalar('with recursive b(id, n) as (select ?::uuid, 1 union all select s.id, b.n + 1 from skills s join b on b.id = s.parent_id) select max(n) from b', [$id]);
        if (($parent === null ? 0 : count($this->above($parent))) + $deep > self::DEPTH) {
            throw ValidationException::withMessages(['parent' => 'Van hasta '.self::DEPTH.' categorías una dentro de otra.']);
        }
        DB::table('skills')->where('id', $id)->update(['parent_id' => $parent]);
    }

    /** @return non-empty-list<stdClass> esta y las que la contienen, de adentro hacia afuera */
    private function above(string $id): array
    {
        /** @var non-empty-list<stdClass> */
        return DB::select('with recursive a(id, parent_id, title, n) as (select id, parent_id, title, 1 from skills where id = ? union all select s.id, s.parent_id, s.title, a.n + 1 from skills s join a on a.parent_id = s.id) select id, title from a order by n', [$id]);
    }

    /** @return non-empty-list<string> los nombres hasta llegar a ella */
    public function pathOf(string $id): array
    {
        /** @var non-empty-list<string> */
        return array_reverse(array_column($this->above($id), 'title'));
    }

    /** Todas las de una rama llevan el nombre de su primera categoría. */
    public function sameRoot(string $bankId): void
    {
        DB::update('with recursive r(id, root) as (select id, title from skills where bank_id = ? and parent_id is null union all select s.id, r.root from skills s join r on r.id = s.parent_id)
            update skills set unit_title = r.root from r where skills.id = r.id and skills.unit_title <> r.root', [$bankId]);
    }

    /** Se borra vacía. Si tiene algo, hay que decir a dónde pasa: sus preguntas y sus categorías no se pierden. */
    public function deleteTopic(string $topicId, ?string $to = null): void
    {
        DB::transaction(function () use ($topicId, $to): void {
            $topic = DB::table('skills')->where('id', $topicId)->first(['bank_id']) ?? abort(404);
            DB::table('question_banks')->where('id', $topic->bank_id)->lockForUpdate()->value('id');
            $children = DB::table('skills')->where('parent_id', $topicId)->get(['id', 'title']);
            if ($children->isNotEmpty() || DB::table('questions')->where('skill_id', $topicId)->exists()) {
                if ($to === null || in_array($to, $this->branch([$topicId]), true) || DB::table('skills')->where('id', $to)->where('bank_id', $topic->bank_id)->where('status', 'ACTIVE')->doesntExist()) {
                    throw ValidationException::withMessages(['to' => 'Elige a qué categoría pasa lo que tiene, quizá archivado.']);
                }
                DB::table('questions')->where('skill_id', $topicId)->update(['skill_id' => $to]);
                foreach ($children as $child) {
                    if (DB::table('skills')->where('parent_id', $to)->where('title', $child->title)->exists()) {
                        DB::table('skills')->where('id', $child->id)->update(['title' => Str::limit($child->title, 140, '').' ('.substr((string) $child->id, -4).')']);
                    }
                    $this->move($child->id, $to);
                }
            }
            DB::table('skills')->where('id', $topicId)->delete();
            $this->sameRoot($topic->bank_id);
        });
    }

    /** @return string el banco del tema. Se detiene si no existe o si no puede cambiarlo */
    public function authorizeTopic(string $topicId): string
    {
        $topic = DB::table('skills')->where('id', $topicId)->first(['bank_id', 'created_by']);
        abort_if($topic === null, 404);
        abort_unless($this->canChange($this->authorize($topic->bank_id), $topic->created_by), 403);

        return $topic->bank_id;
    }

    /**
     * ¿Alguno de estos temas es ese mismo, o lo necesita antes, directa o indirectamente?
     *
     * @param  list<string>  $topics
     */
    private function needs(array $topics, string $target): bool
    {
        $marks = implode(',', array_fill(0, count($topics), '?::uuid'));

        return (bool) DB::scalar("with recursive chain(id) as (
                select unnest(array[$marks])
                union select p.prerequisite_skill_id from skill_prerequisites p join chain on chain.id = p.skill_id
            ) select exists (select 1 from chain where id = ?)", [...$topics, $target]);
    }
}
