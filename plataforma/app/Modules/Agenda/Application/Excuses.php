<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application;

use App\Modules\Agenda\Domain\Events\AttendanceChanged;
use App\Modules\Agenda\Domain\Events\ExcuseDecided;
use App\Modules\Agenda\Domain\Events\ExcuseSent;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/** El motivo de una falta: lo manda la familia y lo decide el docente. Hasta entonces sigue siendo una falta. */
final readonly class Excuses
{
    public function __construct(private TenantContext $context, private CourseDirectory $courses, private StudentDirectory $people) {}

    /** Quien llama ya comprobó que la familia es de ese alumno. */
    public function send(string $guardianId, string $studentId, string $sheetId, string $reason): void
    {
        $this->context->elevate(fn () => DB::transaction(function () use ($guardianId, $studentId, $sheetId, $reason): void {
            $mark = DB::table('attendance_marks as m')->join('attendance_sheets as s', 's.id', '=', 'm.sheet_id')->where('m.sheet_id', $sheetId)->where('m.student_id', $studentId)
                ->lockForUpdate()->first(['m.course_id', 'm.status', 's.held_on']) ?? abort(404);
            if ($mark->status !== 'ABSENT') {
                throw ValidationException::withMessages(['reason' => 'Ese día ya no figura como falta.']);
            }
            // Si el docente no aceptó el motivo anterior, se puede mandar otro
            $sent = DB::table('absence_excuses')->upsert(['tenant_id' => $this->context->tenantId(), 'sheet_id' => $sheetId, 'student_id' => $studentId, 'course_id' => $mark->course_id, 'guardian_id' => $guardianId,
                'reason' => $reason, 'status' => 'PENDING', 'sent_at' => now(), 'decided_by' => null, 'decided_at' => null], ['tenant_id', 'sheet_id', 'student_id']);
            if ($sent > 0) {
                DB::afterCommit(fn () => event(new ExcuseSent($mark->course_id, $sheetId, $studentId, $mark->held_on)));
            }
        }));
    }

    /** @return string el curso */
    public function decide(string $sheetId, string $studentId, bool $accept): string
    {
        return DB::transaction(function () use ($sheetId, $studentId, $accept): string {
            $excuse = DB::table('absence_excuses as e')->join('attendance_sheets as s', 's.id', '=', 'e.sheet_id')->where('e.sheet_id', $sheetId)->where('e.student_id', $studentId)
                ->lockForUpdate()->first(['e.course_id', 'e.guardian_id', 'e.reason', 'e.status', 's.held_on']) ?? abort(404);
            $this->courses->authorize($excuse->course_id);
            // Otro docente del curso pudo decidirlo antes: se queda lo que decidió
            if ($excuse->status !== 'PENDING') {
                return $excuse->course_id;
            }
            DB::table('absence_excuses')->where('sheet_id', $sheetId)->where('student_id', $studentId)->update(['status' => $accept ? 'ACCEPTED' : 'REJECTED', 'decided_by' => $this->context->userId(), 'decided_at' => now()]);
            if ($accept) {
                DB::table('attendance_marks')->where('sheet_id', $sheetId)->where('student_id', $studentId)->where('status', 'ABSENT')->update(['status' => 'EXCUSED', 'reason' => $excuse->reason, 'via' => 'TEACHER']);
            }
            $accept && DB::afterCommit(fn () => event(new AttendanceChanged($excuse->course_id)));
            DB::afterCommit(fn () => event(new ExcuseDecided($excuse->guardian_id, $studentId, $sheetId, $excuse->held_on, $accept)));

            return $excuse->course_id;
        });
    }

    /** @return list<array{sheet_id: string, student_id: string, student: string, date: string, reason: string}> los que esperan respuesta, del más antiguo al más nuevo */
    public function waiting(string $courseId): array
    {
        // Si el docente cambió la marca a mano, ya no hay nada que decidir
        $rows = DB::table('absence_excuses as e')->join('attendance_sheets as s', 's.id', '=', 'e.sheet_id')
            ->join('attendance_marks as m', fn ($j) => $j->on('m.sheet_id', '=', 'e.sheet_id')->on('m.student_id', '=', 'e.student_id'))
            ->where('e.course_id', $courseId)->where('e.status', 'PENDING')->where('m.status', 'ABSENT')->orderBy('s.held_on')->orderBy('e.sent_at')->get(['e.sheet_id', 'e.student_id', 's.held_on', 'e.reason']);
        /** @var list<string> $ids */
        $ids = $rows->pluck('student_id')->unique()->values()->all();
        $names = $this->people->describe($ids);

        return array_values($rows->map(fn (stdClass $r): array => ['sheet_id' => $r->sheet_id, 'student_id' => $r->student_id, 'date' => $r->held_on, 'reason' => $r->reason,
            'student' => isset($names[$r->student_id]) ? "{$names[$r->student_id]['first_name']} {$names[$r->student_id]['last_name']}" : ''])->all());
    }
}
