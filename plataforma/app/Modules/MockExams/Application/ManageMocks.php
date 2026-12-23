<?php

declare(strict_types=1);

namespace App\Modules\MockExams\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\MockExams\Domain\Events\MockPublished;
use App\Modules\Questions\Application\Contracts\MockBank;
use App\Modules\Questions\Application\Contracts\QuestionCatalog;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Los simulacros, para quien los arma. Con intentos, sus áreas ya no cambian: se duplica.
 *
 * @phpstan-import-type Area from MockBank
 *
 * @phpstan-type Exam array{title: string, instructions: string, course_id: string|null, penalty: float, pass: float|null, minutes: int, attempts: int|null, opens_at: string|null, closes_at: string|null, answers: string, show_rank: bool, areas: list<array{name: string, topics: list<string>, level: string, count: int, points: float, questions: list<string>}>}
 */
final readonly class ManageMocks
{
    public function __construct(private AuditTrail $audit,
        private TenantContext $context, private CurrentPerson $person, private CourseDirectory $courses, private CourseStanding $standing,
        private StudentDirectory $people, private MockShelf $shelf, private MockBank $bank, private QuestionCatalog $questions,
    ) {}

    /** @return array<string, mixed> */
    public function show(): array
    {
        $courses = $this->standing->followed();
        $mocks = $this->shelf->all()->filter(fn (stdClass $m): bool => $this->shelf->canManage($m) || ($m->status === 'PUBLISHED' && $m->course_id === null))->values();
        $areas = $this->shelf->areas(array_values($mocks->pluck('id')->all()));
        $picked = $this->questions->describe(array_values(array_unique(array_merge(...array_map(fn (array $a): array => $a['questions'], array_merge(...array_values($areas)))))));
        $taken = $this->bank->taken();

        return [
            'courses' => (object) $courses,
            'topics' => array_values(array_map(fn (array $t): array => [...$t, 'course' => $courses[$t['course_id']] ?? null, 'counts' => (object) $t['counts']], $this->bank->topics(array_keys($courses)))),
            'mocks' => array_values($mocks->map(fn (stdClass $m): array => [
                'id' => $m->id, 'title' => $m->title, 'instructions' => $m->instructions, 'course_id' => $m->course_id, 'course' => $courses[$m->course_id] ?? null,
                'penalty' => (float) $m->penalty, 'pass' => $m->pass_score === null ? null : (float) $m->pass_score, 'minutes' => $m->minutes, 'attempts' => $m->attempts,
                'opens_at' => $m->opens_at, 'closes_at' => $m->closes_at, 'answers' => $m->answers, 'show_rank' => $m->show_rank, 'status' => $m->status,
                'mine' => $this->shelf->canManage($m), 'taken' => $taken[$m->id] ?? 0,
                'areas' => array_map(fn (array $a): array => [...$a, 'questions' => array_values(array_filter(array_map(fn (string $q): ?array => $picked[$q] ?? null, $a['questions'])))], $areas[$m->id] ?? []),
            ])->all()),
        ];
    }

    /** @param Exam $data */
    public function save(?string $id, array $data, bool $publish): void
    {
        $isNew = DB::transaction(function () use ($id, $data, $publish): ?stdClass {
            $before = $id === null ? null : $this->mine($id, lock: true);
            if ($data['course_id'] !== null && $data['course_id'] !== $before?->course_id) {
                $this->courses->authorize($data['course_id']);
            }
            $row = ['title' => $data['title'], 'instructions' => $data['instructions'], 'course_id' => $data['course_id'], 'penalty' => $data['penalty'], 'pass_score' => $data['pass'], 'minutes' => $data['minutes'],
                'attempts' => $data['attempts'], 'opens_at' => $data['opens_at'], 'closes_at' => $data['closes_at'], 'answers' => $data['answers'], 'show_rank' => $data['show_rank']];
            $id ??= (string) Str::uuid7();
            if ($before !== null && ($this->bank->taken()[$id] ?? 0) > 0) {
                $this->mustKeep($before, $data);
                DB::table('mock_exams')->where('id', $id)->update($row);
            } else {
                $this->mustFit($data);
                $before === null
                    ? DB::table('mock_exams')->insert([...$row, 'id' => $id, 'tenant_id' => $this->context->tenantId(), 'created_by' => $this->person->id()])
                    : DB::table('mock_exams')->where('id', $id)->update($row);
                $this->putAreas($id, $data['areas']);
            }

            return $publish || $before?->status === 'PUBLISHED' ? $this->turnOn($id) : null;
        });
        $this->announce($isNew);
    }

    public function publish(string $id, bool $on): void
    {
        $this->announce(DB::transaction(function () use ($id, $on): ?stdClass {
            $mock = $this->mine($id, lock: true);
            if ($on) {
                $published = $this->turnOn($id);
                $this->audit->note('mock.published', 'mock', $id, ['name' => $mock->title]);

                return $published;
            }
            DB::table('mock_exams')->where('id', $id)->update(['status' => 'DRAFT']);
            $this->audit->note('mock.withdrawn', 'mock', $id, ['name' => $mock->title]);

            return null;
        }));
    }

    /** Una copia en borrador, sin fechas. */
    public function duplicate(string $id): void
    {
        $mock = $this->mine($id);
        DB::transaction(function () use ($mock): void {
            $copy = (string) Str::uuid7();
            DB::table('mock_exams')->insert([...array_diff_key((array) $mock, ['created_at' => 1]), 'id' => $copy, 'title' => Str::limit($mock->title, 71, '…').' (copia)', 'status' => 'DRAFT', 'created_by' => $this->person->id(),
                'opens_at' => null, 'closes_at' => null, 'answers' => $mock->answers === 'CLOSE' ? 'END' : $mock->answers]);
            $this->putAreas($copy, $this->shelf->areas([$mock->id])[$mock->id] ?? []);
        });
    }

    /** Quien lo rindió conserva su resultado. */
    public function remove(string $id): void
    {
        $this->mine($id);
        DB::table('mock_exams')->where('id', $id)->update(['status' => 'ARCHIVED']);
    }

    /** @return list<array<string, mixed>> un ejemplo de lo que recibiría un alumno */
    public function sample(string $id): array
    {
        $mock = $this->mine($id);

        return $this->bank->sample($this->shelf->areas([$id])[$id] ?? [], $mock->course_id, $this->person->id());
    }

    /** @return array<string, mixed> el mejor intento de cada alumno */
    public function results(string $id): array
    {
        $mock = $this->mine($id);
        $areas = $this->shelf->areas([$id])[$id] ?? [];
        $results = $this->bank->results($id);
        $people = $this->people->describe(array_keys($results));
        $rows = [];
        $place = 0;
        foreach ($results as $student => $score) {
            // Los empatados comparten puesto
            $place = $rows !== [] && $rows[count($rows) - 1]['points'] === $score['points'] ? $place : count($rows) + 1;
            $who = $people[$student] ?? null;
            $rows[] = ['id' => $student, 'place' => $place, 'name' => $who === null ? 'Alumno' : "{$who['first_name']} {$who['last_name']}", 'points' => $score['points'], 'minutes' => $score['minutes'], 'finished_at' => $score['finished_at'],
                'areas' => array_map(fn (array $a): array => $score['areas'][$a['id']] ?? ['right' => 0, 'total' => 0], $areas)];
        }

        return [
            'id' => $id, 'title' => $mock->title, 'pass' => $mock->pass_score === null ? null : (float) $mock->pass_score,
            'max' => array_sum(array_map(fn (array $a): float => $a['count'] * $a['points'], $areas)), 'areas' => array_column($areas, 'name'),
            'students' => $rows, 'hardest' => $this->bank->hardest($id),
        ];
    }

    private function mine(string $id, bool $lock = false): stdClass
    {
        $mock = DB::table('mock_exams')->where('id', $id)->where('status', '<>', 'ARCHIVED')->when($lock, fn ($q) => $q->lockForUpdate())->first() ?? abort(404);
        abort_unless($this->shelf->canManage($mock), 403, 'Este simulacro lo creó otra persona.');

        return $mock;
    }

    /** @return stdClass|null el simulacro, si recién ahora se publica */
    private function turnOn(string $id): ?stdClass
    {
        $mock = $this->shelf->find($id);
        $areas = $this->shelf->areas([$id])[$id] ?? [];
        $short = $this->bank->shortage($areas, $mock->course_id);
        if ($short !== null) {
            $name = $areas[$short['area']]['name'];
            $has = $short['has'] === 1 ? 'hay 1 pregunta' : "hay {$short['has']} preguntas";
            throw ValidationException::withMessages(['publish' => $short['needs'] > $areas[$short['area']]['count']
                ? "En «{$name}» $has y se necesitan {$short['needs']}, porque comparte temas con otra área. Pide menos o elige otros temas."
                : "En «{$name}» $has de ese nivel y pides {$short['needs']}. Pide menos, cambia el nivel o agrega temas."]);
        }
        if ($mock->status === 'PUBLISHED') {
            return null;
        }
        if ($mock->closes_at !== null && Carbon::parse($mock->closes_at)->isPast()) {
            throw ValidationException::withMessages(['publish' => 'La fecha de cierre ya pasó: nadie podría rendirlo.']);
        }
        DB::table('mock_exams')->where('id', $id)->update(['status' => 'PUBLISHED']);

        return $mock;
    }

    private function announce(?stdClass $mock): void
    {
        if ($mock !== null) {
            event(new MockPublished($mock->id, $mock->title, $mock->course_id, $mock->opens_at === null || Carbon::parse($mock->opens_at)->isPast()));
        }
    }

    /**
     * Los temas y las preguntas son del banco general o del curso del simulacro: otro alumno no ve lo de un curso ajeno.
     *
     * @param  Exam  $data
     */
    private function mustFit(array $data): void
    {
        $topics = $this->bank->topics($data['course_id'] === null ? [] : [$data['course_id']]);
        $seen = [];
        foreach ($data['areas'] as $k => $area) {
            if (array_diff($area['topics'], array_keys($topics)) !== []) {
                throw ValidationException::withMessages(["areas.$k.topics" => 'Uno de esos temas no tiene preguntas para este simulacro. Elige otro.']);
            }
            if ($this->bank->unfit($area['questions'], $data['course_id']) !== []) {
                throw ValidationException::withMessages(["areas.$k.questions" => 'Una de esas preguntas no sirve aquí: está en un cuestionario, la califica un docente o ya no está publicada. Quítala.']);
            }
            if (array_intersect($area['questions'], $seen) !== []) {
                throw ValidationException::withMessages(["areas.$k.questions" => 'Una de esas preguntas ya está en otra área.']);
            }
            $seen = [...$seen, ...$area['questions']];
        }
    }

    /** @param Exam $data */
    private function mustKeep(stdClass $before, array $data): void
    {
        // El orden de los temas no importa; el de las preguntas elegidas, sí
        $plain = fn (array $areas): array => array_map(function (array $a): array {
            sort($a['topics']);

            return [$a['name'], $a['topics'], $a['level'], $a['count'], (float) $a['points'], $a['questions']];
        }, $areas);
        if ($plain($data['areas']) !== $plain($this->shelf->areas([$before->id])[$before->id] ?? []) || (float) $before->penalty !== $data['penalty'] || $before->course_id !== $data['course_id']) {
            throw ValidationException::withMessages(['areas' => 'Ya lo rindió alguien: sus áreas, su puntaje y para quién es no cambian. Duplícalo para hacer otro.']);
        }
    }

    /** @param list<array{name: string, topics: list<string>, level: string, count: int, points: float, questions: list<string>}> $areas */
    private function putAreas(string $mockId, array $areas): void
    {
        $tenant = ['tenant_id' => $this->context->tenantId()];
        DB::table('mock_exam_areas')->where('mock_exam_id', $mockId)->delete();
        foreach ($areas as $k => $a) {
            $id = (string) Str::uuid7();
            DB::table('mock_exam_areas')->insert([...$tenant, 'id' => $id, 'mock_exam_id' => $mockId, 'position' => $k + 1, 'name' => $a['name'], 'level' => $a['level'], 'question_count' => $a['count'], 'points' => $a['points']]);
            DB::table('mock_area_topics')->insert(array_map(fn (string $t): array => [...$tenant, 'area_id' => $id, 'skill_id' => $t], $a['topics']));
            DB::table('mock_area_questions')->insert(array_map(fn (string $q, int $i): array => [...$tenant, 'area_id' => $id, 'question_id' => $q, 'position' => $i + 1], $a['questions'], array_keys($a['questions'])));
        }
    }
}
