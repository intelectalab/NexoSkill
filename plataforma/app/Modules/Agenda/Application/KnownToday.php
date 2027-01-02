<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application;

use App\Modules\Agenda\Application\Contracts\TodayAttendance;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

final readonly class KnownToday implements TodayAttendance
{
    public function arrival(string $sheetId, string $studentId): ?array
    {
        $mark = DB::table('attendance_marks as m')->join('attendance_sheets as s', 's.id', '=', 'm.sheet_id')->where('m.sheet_id', $sheetId)->where('m.student_id', $studentId)
            ->where('s.held_on', LocalTime::today())->whereIn('m.status', ['PRESENT', 'LATE'])->first(['m.status', 'm.via']);

        return $mark === null ? null : ['via' => $mark->via, 'late' => $mark->status === 'LATE'];
    }

    public function missing(string $sheetId, array $studentIds): array
    {
        $today = LocalTime::today();
        // Las faltas que pone el servidor no cuentan como haber pasado lista; y mientras siga abierta para marcar, todavía puede llegar. La que pasa el docente vale apenas la guarda
        if (! DB::table('attendance_marks as m')->join('attendance_sheets as s', 's.id', '=', 'm.sheet_id')->where('m.sheet_id', $sheetId)->where('s.held_on', $today)->where('m.via', '<>', 'AUTO')
            ->where(fn (Builder $q) => $q->where('s.mode', 'TEACHER')->orWhere('s.closes_at', '<=', now()))->exists()) {
            return [];
        }
        /** @var list<string> $absent */
        $absent = DB::table('attendance_marks')->where('sheet_id', $sheetId)->whereIn('student_id', $studentIds)->where('status', 'ABSENT')->pluck('student_id')->all();
        // Con una falta justificada en otro curso, la familia ya lo sabe
        $known = DB::table('attendance_marks as m')->join('attendance_sheets as s', 's.id', '=', 'm.sheet_id')->where('s.held_on', $today)->whereIn('m.student_id', $absent)->where('m.status', '<>', 'ABSENT')->pluck('m.student_id')->all();

        return array_values(array_diff($absent, $known));
    }
}
