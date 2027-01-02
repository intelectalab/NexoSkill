<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * El alumno marca su propia asistencia. La base no le deja escribirla: aquí se comprueba que es él, que está en el curso y
 * en la sección, que es la hora y que esa sesión la marca el alumno; recién entonces la escribe el servidor.
 */
final readonly class SelfAttendance
{
    /** Intentos del código por minuto. */
    private const int TRIES = 5;

    public function __construct(private TenantContext $context, private CourseDirectory $courses, private Sessions $sessions, private RoomCode $codes, private MarkArrival $arrivals) {}

    /** @return list<array{id: string, course_id: string, course: string, title: string|null, needs_code: bool, until: string}> lo que ese alumno puede marcar ahora */
    public function open(string $studentId): array
    {
        $courses = $this->courses->attended($studentId);

        return $this->context->elevate(function () use ($studentId, $courses): array {
            $sheets = DB::table('attendance_sheets as s')->whereIn('s.course_id', array_keys($courses))->whereIn('s.mode', ['OPEN', 'ROOM'])->where('s.opens_at', '<=', now())->where('s.closes_at', '>=', now())->whereNull('s.closed_at')
                ->whereNotExists(fn ($q) => $q->from('attendance_marks as m')->whereColumn('m.sheet_id', 's.id')->where('m.student_id', $studentId))->orderBy('s.closes_at')->get(['s.id', 's.course_id', 's.title', 's.mode', 's.closes_at']);
            $zone = LocalTime::zone();

            return array_values($sheets->map(fn (stdClass $s): array => ['id' => $s->id, 'course_id' => $s->course_id, 'course' => $courses[$s->course_id], 'title' => $s->title, 'needs_code' => $s->mode === 'ROOM',
                'until' => Carbon::parse($s->closes_at)->setTimezone($zone)->format('H:i')])->all());
        });
    }

    /** @return array{status: string, already: bool} */
    public function mark(string $studentId, string $sheetId, string $code): array
    {
        $courses = $this->courses->attended($studentId);

        return $this->context->elevate(function () use ($studentId, $sheetId, $code, $courses): array {
            $sheet = DB::table('attendance_sheets')->where('id', $sheetId)->first(['course_id', 'activity_id', 'mode', 'opens_at', 'closes_at', 'closed_at']);
            abort_unless($sheet !== null && isset($courses[$sheet->course_id]) && in_array($studentId, $this->sessions->expected($sheet->course_id, $sheet->activity_id), true), 404);
            match (true) {
                $sheet->mode === 'LIVE' => self::refuse('Tu asistencia se marca sola al entrar a la clase en vivo.'),
                ! in_array($sheet->mode, ['OPEN', 'ROOM'], true) => self::refuse('En esta clase la asistencia la marca tu docente.'),
                now()->lt(Carbon::parse($sheet->opens_at)) => self::refuse('Todavía no empieza la hora de marcar.'),
                $sheet->closed_at !== null || now()->gt(Carbon::parse($sheet->closes_at)) => self::refuse('Ya pasó la hora de marcar. Habla con tu docente.'),
                default => null,
            };
            if ($sheet->mode === 'ROOM') {
                $this->check($studentId, $sheetId, $code);
            }

            return $this->arrivals->mark($sheetId, $studentId, $sheet->mode);
        });
    }

    private function check(string $studentId, string $sheetId, string $code): void
    {
        $key = "attendance-code:{$this->context->tenantId()}:$studentId";
        // Se cuenta antes de mirar: muchos intentos a la vez tampoco pasan
        if (RateLimiter::hit($key, 60) > self::TRIES) {
            self::refuse('Probaste muchas veces. Espera un minuto y vuelve a escribir el código.');
        }
        if (! $this->codes->matches($sheetId, $code)) {
            self::refuse('Ese código no es el que se ve ahora. Mira la pantalla del salón y escríbelo otra vez.');
        }
        RateLimiter::clear($key);
    }

    private static function refuse(string $message): never
    {
        throw ValidationException::withMessages(['code' => $message]);
    }
}
