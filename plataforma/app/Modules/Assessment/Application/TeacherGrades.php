<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application;

use App\Modules\Assessment\Domain\Events\GradeChanged;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;
use stdClass;

/** El libro de notas de un curso. Quien llama ya comprobó con CourseDirectory que puede verlo. */
final readonly class TeacherGrades
{
    public function __construct(private AuditTrail $audit, private Gradebook $book, private Overrides $overrides, private CourseDirectory $courses, private StudentDirectory $students) {}

    /** @return array<string, mixed> */
    public function sheet(string $courseId): array
    {
        $rules = $this->book->rules($courseId);
        if ($rules === null) {
            return ['published' => false, 'items' => [], 'students' => [], 'scale' => null];
        }
        $ids = $this->courses->students($courseId);
        $people = $this->students->describe($ids);
        $cells = $this->book->cells($courseId, $rules, $ids);
        $shares = Gradebook::shares($rules);
        $scale = $rules['scale'];

        $rows = array_map(function (string $id) use ($rules, $people, $cells, $scale): array {
            $final = $this->book->final($rules, $cells[$id] ?? []);

            return ['id' => $id, ...($people[$id] ?? ['first_name' => '', 'last_name' => '', 'email' => null, 'code' => null]),
                'final' => $final['percent'] === null ? null : ['shown' => $scale->show($final['percent']), 'passes' => $scale->passes($final['percent'])],
                'cells' => array_map(fn (array $c): array => ['shown' => $c['percent'] === null ? null : $scale->show($c['percent']), 'input' => $scale->input($c['percent']),
                    'passes' => $c['percent'] !== null && $scale->passes($c['percent']), 'state' => $c['state'], 'changed' => $c['changed']], $cells[$id] ?? []),
                'notes' => (object) $final['notes'],
            ];
        }, $rules['items'] === [] ? [] : $ids);
        usort($rows, fn (array $a, array $b): int => mb_strtolower("{$a['last_name']} {$a['first_name']}") <=> mb_strtolower("{$b['last_name']} {$b['first_name']}"));

        return [
            'published' => true, 'students' => $rows,
            'scale' => ['letters' => array_column($scale->bands, 'label'), 'max' => $scale->max, 'pass' => $scale->show($scale->passPercent)],
            'items' => array_map(fn (array $i): array => ['id' => $i['id'], 'type' => $i['type'], 'title' => $i['title'], 'share' => $shares[$i['id']] ?? 0, 'substitute' => $i['substitute']], $rules['items']),
        ];
    }

    /** Cambia una nota a mano. La anterior queda guardada con el motivo. Sin nota, vuelve a la original. */
    public function change(string $courseId, string $studentId, string $itemId, ?string $grade, string $reason): void
    {
        // La de asistencia no llega aquí: se corrige en sus listas, que dicen de qué día sale
        $rules = $this->book->rules($courseId) ?? abort(404);
        abort_unless($itemId !== Gradebook::ATTENDANCE && in_array($itemId, array_column($rules['items'], 'id'), true) && in_array($studentId, $this->courses->students($courseId), true), 404);
        try {
            $percent = $grade === null ? null : $rules['scale']->toPercent($grade);
        } catch (InvalidArgumentException $e) {
            throw ValidationException::withMessages(['grade' => $e->getMessage()]);
        }

        DB::transaction(function () use ($courseId, $studentId, $itemId, $percent, $reason, $rules): void {
            // Dos docentes a la vez: cada cambio guarda como anterior la nota que de verdad había
            DB::table('course_activities')->where('id', $itemId)->lockForUpdate()->value('id');
            $cell = $this->book->cells($courseId, $rules, [$studentId])[$studentId][$itemId];
            if ($percent === null && ! $cell['changed']) {
                throw ValidationException::withMessages(['grade' => 'Esta nota ya es la original.']);
            }
            $this->overrides->add($courseId, $itemId, $studentId, $percent, $cell['percent'], $reason);
            $this->audit->note('grade.changed', 'person', $studentId, ['name' => array_column($rules['items'], 'title', 'id')[$itemId], 'course' => $courseId, 'item' => $itemId]);
            event(new GradeChanged($courseId, $studentId, $itemId, 'CHANGED'));
        });
    }

    /** @return list<array<string, mixed>> */
    public function history(string $courseId, string $studentId, string $itemId): array
    {
        $scale = ($this->book->rules($courseId) ?? abort(404))['scale'];
        $rows = $this->overrides->history($courseId, $itemId, $studentId);
        $names = DB::table('users')->whereIn('id', array_map(fn (stdClass $r): string => $r->created_by, $rows))->selectRaw("id, first_name || ' ' || last_name as name")->pluck('name', 'id');

        return array_map(fn (stdClass $r): array => ['at' => $r->created_at, 'by' => $names[$r->created_by] ?? '', 'reason' => $r->reason,
            'from' => $r->previous_percent === null ? null : $scale->show((float) $r->previous_percent), 'to' => $r->percent === null ? null : $scale->show((float) $r->percent)], $rows);
    }
}
