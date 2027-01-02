<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application;

use App\Modules\Agenda\Domain\Events\StudentArrived;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/** Escribe que un alumno llegó. Quien llama ya comprobó que puede hacerlo; aquí se decide si llegó a tiempo y que no se repita. */
final readonly class MarkArrival
{
    public function __construct(private TenantContext $context) {}

    /**
     * @param  string  $via  CARNET, OPEN, ROOM o LIVE
     * @param  Carbon|null  $at  cuándo llegó, si no es ahora
     * @return array{status: string, already: bool} «already»: ya tenía una marca, y se queda como estaba
     */
    public function mark(string $sheetId, string $studentId, string $via, ?Carbon $at = null): array
    {
        return $this->context->elevate(fn (): array => DB::transaction(function () use ($sheetId, $studentId, $via, $at): array {
            // De a uno por lista: ni dos lecturas del mismo carné, ni una marca mientras se cierra
            $sheet = DB::table('attendance_sheets')->where('id', $sheetId)->lockForUpdate()->first(['course_id', 'held_on', 'late_after']) ?? abort(404);
            $today = $sheet->held_on === LocalTime::today();
            $mine = fn () => DB::table('attendance_marks')->where('sheet_id', $sheetId)->where('student_id', $studentId);
            $mark = $mine()->first(['status', 'via']);
            if ($mark !== null && ! ($today && $mark->status === 'ABSENT' && $mark->via === 'AUTO')) {
                return ['status' => $mark->status, 'already' => true];
            }
            $at ??= now();
            $late = $sheet->late_after !== null && $at->gt(Carbon::parse($sheet->late_after));
            $row = ['status' => $late ? 'LATE' : 'PRESENT', 'reason' => null, 'via' => $via, 'marked_at' => $at];
            $mark === null
                ? DB::table('attendance_marks')->insert([...$row, 'tenant_id' => $this->context->tenantId(), 'sheet_id' => $sheetId, 'course_id' => $sheet->course_id, 'student_id' => $studentId])
                : $mine()->update($row);
            if ($today) {
                DB::afterCommit(fn () => event(new StudentArrived($sheet->course_id, $sheetId, $studentId, $at->toIso8601String(), $late)));
            }

            return ['status' => $row['status'], 'already' => false];
        }));
    }
}
