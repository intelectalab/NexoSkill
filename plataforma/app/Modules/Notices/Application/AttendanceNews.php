<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Modules\Agenda\Application\Contracts\TodayAttendance;
use App\Modules\Agenda\Domain\Events\AttendanceClosed;
use App\Modules\Agenda\Domain\Events\StudentArrived;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\Guardianship;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Notices\Application\Contracts\AttendanceRules;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Throwable;

/** A la familia: que llegó, y que no registró asistencia. Uno de cada uno por hijo y por día, aunque tenga cinco cursos. */
final readonly class AttendanceNews implements AttendanceRules
{
    public function __construct(private TenantContext $context, private TodayAttendance $today, private CourseDirectory $courses, private StudentDirectory $people, private Guardianship $families, private Notifier $notifier, private AuditTrail $audit) {}

    public function show(): array
    {
        $row = $this->settings();

        return ['arrival' => $row['tell_arrival'], 'absence' => $row['tell_absence']];
    }

    public function save(bool $arrival, bool $absence): void
    {
        DB::transaction(function () use ($arrival, $absence): void {
            DB::table('tenant_settings')->where('tenant_id', $this->context->tenantId())->update(['tell_arrival' => $arrival, 'tell_absence' => $absence]);
            $this->audit->note('institution.attendance_news', 'institution', null, []);
        });
    }

    public function arrived(StudentArrived $event): void
    {
        $this->later(fn (string $tenant): TellAttendance => new TellAttendance($tenant, $event->courseId, $event->sheetId, [$event->studentId], $event->at));
    }

    public function closed(AttendanceClosed $event): void
    {
        $event->absentStudentIds === [] || $this->later(fn (string $tenant): TellAttendance => new TellAttendance($tenant, $event->courseId, $event->sheetId, $event->absentStudentIds, null));
    }

    /** Corre en cola, con permiso de servidor. */
    public function tellArrival(string $courseId, string $sheetId, string $studentId, string $at): void
    {
        $settings = $this->settings();
        $mark = $settings['tell_arrival'] ? $this->today->arrival($sheetId, $studentId) : null;
        if ($mark === null) {
            return;
        }
        $when = Carbon::parse($at)->setTimezone($settings['timezone']);
        $this->tell([$studentId], 'arrived', $when, fn (string $name): array => [
            // Si pasó lista el docente, la hora es la de la lista: no se dice como si fuera la de su llegada
            match ($mark['via']) {
                'TEACHER' => "$name asistió hoy, ".self::day($when),
                'LIVE' => "$name entró a su clase en vivo a las {$when->format('H:i')}",
                default => "$name llegó a las {$when->format('H:i')}",
            },
            ($mark['via'] === 'TEACHER' ? 'Su docente registró su asistencia en ' : 'Marcó su asistencia en ').$this->course($courseId).' el '.self::day($when).($mark['late'] ? ', después de la hora de entrada.' : '.'),
        ], 'INFO');
    }

    /** @param list<string> $studentIds */
    public function tellAbsence(string $courseId, string $sheetId, array $studentIds): void
    {
        $settings = $this->settings();
        $missing = $settings['tell_absence'] ? $this->today->missing($sheetId, $studentIds) : [];
        $now = now()->setTimezone($settings['timezone']);
        // Dice lo que se sabe: que no está registrada. No que faltó: el carné pudo fallar
        $this->tell($missing, 'absent', $now, fn (string $name): array => [
            "$name no registró asistencia hoy, ".self::day($now),
            'Ya se pasó lista en '.$this->course($courseId).' y no figura su llegada. Si fue un error o tiene un motivo, puedes escribirlo en «Asistencia».',
        ], 'WARNING');
    }

    /**
     * @param  list<string>  $studentIds
     * @param  callable(string): array{string, string}  $write  con su nombre, el título y el mensaje
     * @param  'INFO'|'WARNING'  $severity
     */
    private function tell(array $studentIds, string $what, Carbon $day, callable $write, string $severity): void
    {
        $families = $studentIds === [] ? [] : $this->families->hearing($studentIds);
        $names = $families === [] ? [] : $this->people->describe($studentIds);
        foreach ($names as $student => $person) {
            $to = array_map(strval(...), array_keys(array_filter($families, fn (array $children): bool => in_array((string) $student, $children, true))));
            if ($to !== []) {
                [$title, $body] = $write($person['first_name']);
                $this->notifier->send($to, 'FAMILY', $title, $body, '/asistencia', "$what:$student:{$day->toDateString()}", severity: $severity, action: 'Ver su asistencia');
            }
        }
    }

    /**
     * Nunca retrasa ni impide marcar: si ni siquiera se pudo dejar para después, la marca vale igual.
     *
     * @param  callable(string): TellAttendance  $job
     */
    private function later(callable $job): void
    {
        try {
            dispatch($job((string) $this->context->tenantId()))->afterCommit();
        } catch (Throwable $e) {
            report($e);
        }
    }

    /** @return array{tell_arrival: bool, tell_absence: bool, timezone: string} */
    private function settings(): array
    {
        $row = DB::table('tenant_settings')->where('tenant_id', $this->context->tenantId())->first(['tell_arrival', 'tell_absence', 'timezone']);

        return ['tell_arrival' => (bool) ($row->tell_arrival ?? false), 'tell_absence' => (bool) ($row->tell_absence ?? false), 'timezone' => (string) ($row->timezone ?? 'America/Lima')];
    }

    private function course(string $id): string
    {
        $title = $this->courses->titles([$id])[$id] ?? null;

        return $title === null ? 'su curso' : "«{$title}»";
    }

    private static function day(Carbon $at): string
    {
        return $at->copy()->settings(['locale' => 'es'])->isoFormat('D [de] MMMM');
    }
}
