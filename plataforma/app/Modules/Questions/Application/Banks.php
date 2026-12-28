<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * El banco general y el de cada curso, con sus temas. Reglas de quién toca qué:
 * el de un curso, sus docentes; en el general todos agregan, y cada cosa la cambia quien la creó o el administrador.
 */
final readonly class Banks
{
    public function __construct(private TenantContext $context, private CurrentPerson $person, private CourseDirectory $courses) {}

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

    /** ¿Puede cambiar algo de este banco que creó otra persona? */
    public function canChange(?string $courseId, ?string $author): bool
    {
        return $courseId !== null || $this->person->isAdministrator() || $author === $this->person->id();
    }

    /** @return array<string, mixed> */
    public function show(string $bankId): array
    {
        $course = $this->authorize($bankId);
        $topics = DB::table('skills')->where('bank_id', $bankId)->where('status', 'ACTIVE')->orderBy('unit_title')->orderBy('order_index')->orderBy('title')
            ->get(['id', 'unit_title', 'title', 'concept_text', 'created_by',
                DB::raw("(select count(*) from questions q where q.tenant_id = skills.tenant_id and q.skill_id = skills.id and q.status <> 'ARCHIVED') as questions")]);
        $before = DB::table('skill_prerequisites')->whereIn('skill_id', $topics->pluck('id')->all())->get(['skill_id', 'prerequisite_skill_id'])->groupBy('skill_id');

        return [
            'id' => $bankId,
            'course_id' => $course,
            // Los archivos que esta persona subió y todavía no guarda
            'readings' => DB::table('question_readings')->where('bank_id', $bankId)->where('user_id', $this->context->userId())->count(),
            'topics' => $topics->map(fn (object $t): array => [
                'id' => $t->id, 'unit' => $t->unit_title, 'title' => $t->title, 'concept' => $t->concept_text, 'questions' => (int) $t->questions,
                'before' => $before->get($t->id)?->pluck('prerequisite_skill_id')->values()->all() ?? [],
                'can_change' => $this->canChange($course, $t->created_by),
            ])->values()->all(),
        ];
    }

    /** @param array<string, mixed> $data */
    public function saveTopic(string $bankId, ?string $topicId, array $data): string
    {
        $clean = validator($data, [
            'unit' => ['required', 'string', 'max:150'],
            'title' => ['required', 'string', 'max:150'],
            'concept' => ['nullable', 'string', 'max:10000'],
            'before' => ['array', 'max:10'],
            'before.*' => ['uuid', 'distinct', Rule::exists('skills', 'id')->where('bank_id', $bankId)->where('status', 'ACTIVE')],
        ], [
            'unit.*' => 'Escribe la materia o unidad, de hasta 150 letras.',
            'title.*' => 'Escribe el tema, de hasta 150 letras.',
            'concept.*' => 'La explicación admite hasta 10 000 letras.',
            'before.*' => 'Elige temas de este mismo banco, hasta 10.',
        ])->validate();
        $row = ['unit_title' => Str::squish($clean['unit']), 'title' => Str::squish($clean['title']), 'concept_text' => trim((string) ($clean['concept'] ?? ''))];
        $before = array_values($clean['before'] ?? []);

        return DB::transaction(function () use ($bankId, $topicId, $row, $before): string {
            // Dos cambios a la vez podrían cerrar un círculo entre los dos: van de a uno por banco
            DB::table('question_banks')->where('id', $bankId)->lockForUpdate()->value('id');

            $taken = DB::table('skills')->where('bank_id', $bankId)->where('unit_title', $row['unit_title'])->where('title', $row['title'])
                ->when($topicId !== null, fn ($q) => $q->where('id', '<>', $topicId))->exists();
            if ($taken) {
                throw ValidationException::withMessages(['title' => 'Ese tema ya existe en esa materia o unidad.']);
            }

            $id = $topicId ?? (string) Str::uuid7();
            if ($topicId === null) {
                DB::table('skills')->insert([...$row, 'id' => $id, 'tenant_id' => $this->context->tenantId(), 'bank_id' => $bankId, 'created_by' => $this->person->id(),
                    'order_index' => (int) DB::table('skills')->where('bank_id', $bankId)->max('order_index') + 1]);
            } else {
                DB::table('skills')->where('id', $id)->update($row);
            }

            if ($before !== [] && $this->needs($before, $id)) {
                throw ValidationException::withMessages(['before' => 'Esa condición forma un círculo: uno de esos temas ya necesita este.']);
            }
            DB::table('skill_prerequisites')->where('skill_id', $id)->delete();
            DB::table('skill_prerequisites')->insert(array_map(fn (string $b): array => ['tenant_id' => $this->context->tenantId(), 'skill_id' => $id, 'prerequisite_skill_id' => $b], $before));

            return $id;
        });
    }

    public function deleteTopic(string $topicId): void
    {
        DB::transaction(function () use ($topicId): void {
            DB::table('skills')->where('id', $topicId)->lockForUpdate()->value('id');
            if (DB::table('questions')->where('skill_id', $topicId)->exists()) {
                throw ValidationException::withMessages(['topic' => 'Este tema tiene preguntas, quizá archivadas. Pásalas a otro tema antes de quitarlo.']);
            }
            DB::table('skills')->where('id', $topicId)->delete();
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
