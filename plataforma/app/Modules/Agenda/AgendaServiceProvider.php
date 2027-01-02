<?php

declare(strict_types=1);

namespace App\Modules\Agenda;

use App\Modules\Agenda\Application\Attendance;
use App\Modules\Agenda\Application\Calendar;
use App\Modules\Agenda\Application\Campuses;
use App\Modules\Agenda\Application\CloseAttendance;
use App\Modules\Agenda\Application\Contracts\AttendanceTally;
use App\Modules\Agenda\Application\Contracts\OpenCampuses;
use App\Modules\Agenda\Application\Contracts\StudentAttendance;
use App\Modules\Agenda\Application\Contracts\StudentCalendar;
use App\Modules\Agenda\Application\Contracts\TodayAttendance;
use App\Modules\Agenda\Application\Contracts\WeeklySchedule;
use App\Modules\Agenda\Application\CountAttendance;
use App\Modules\Agenda\Application\FollowLiveClass;
use App\Modules\Agenda\Application\KnownToday;
use App\Modules\Agenda\Application\SendReminders;
use App\Modules\Agenda\Application\Timetable;
use App\Modules\Agenda\Http\AttendanceController;
use App\Modules\Agenda\Http\CalendarController;
use App\Modules\Agenda\Http\CalendarLinkController;
use App\Modules\Agenda\Http\CampusController;
use App\Modules\Agenda\Http\SessionController;
use App\Modules\Agenda\Http\StudentCardController;
use App\Modules\Agenda\Http\TimetableController;
use App\Modules\Participation\Domain\Events\ClassChanged;
use App\Modules\Participation\Domain\Events\ClassJoined;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** El calendario, el horario, las sedes y la asistencia. */
final class AgendaServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(StudentAttendance::class, Attendance::class);
        $this->app->bind(AttendanceTally::class, CountAttendance::class);
        $this->app->bind(TodayAttendance::class, KnownToday::class);
        $this->app->bind(OpenCampuses::class, Campuses::class);
        $this->app->bind(WeeklySchedule::class, Timetable::class);
        $this->app->bind(StudentCalendar::class, Calendar::class);
    }

    public function boot(): void
    {
        $this->callAfterResolving(Schedule::class, fn (Schedule $schedule) => $schedule->job(new SendReminders)->everyFiveMinutes());
        $this->callAfterResolving(Schedule::class, fn (Schedule $schedule) => $schedule->job(new CloseAttendance)->everyFiveMinutes());
        Event::listen(ClassJoined::class, [FollowLiveClass::class, 'joined']);
        Event::listen(ClassChanged::class, [FollowLiveClass::class, 'changed']);
        Route::prefix('api/v1')->middleware('institution')->group(function (): void {
            Route::middleware('person')->prefix('calendar')->group(function (): void {
                Route::get('/', [CalendarController::class, 'index']);
                Route::post('move', [CalendarController::class, 'move'])->middleware('may:calendar.edit');
                Route::get('link', [CalendarLinkController::class, 'show']);
                Route::post('link', [CalendarLinkController::class, 'renew']);
                Route::delete('link', [CalendarLinkController::class, 'destroy']);
                Route::post('events', [CalendarController::class, 'store'])->middleware('may:calendar.edit');
                Route::put('events/{event}', [CalendarController::class, 'update'])->whereUuid('event')->middleware('may:calendar.edit');
                Route::delete('events/{event}', [CalendarController::class, 'destroy'])->whereUuid('event')->middleware('may:calendar.edit');
            });
            Route::middleware('person:TEACHER,COORDINATOR')->prefix('calendar')->group(function (): void {
                Route::get('places', [CalendarController::class, 'places']);
                Route::post('items', [CalendarController::class, 'create'])->middleware('may:calendar.edit');
            });
            // Lo piden Google, Outlook o Apple, sin sesión: el enlace es la llave
            Route::get('calendar/feed/{token}.ics', [CalendarLinkController::class, 'feed'])->where('token', '[A-Za-z0-9]{48}')->middleware('throttle:60,1');
            Route::middleware('person:STUDENT,TEACHER,COORDINATOR')->get('schedule', [TimetableController::class, 'index']);
            Route::middleware('person:COORDINATOR')->get('schedule/teachers', [TimetableController::class, 'teachers']);
            Route::middleware('person:TEACHER,COORDINATOR')->group(function (): void {
                Route::get('schedule/courses', [TimetableController::class, 'courses']);
                Route::post('schedule', [TimetableController::class, 'store'])->middleware('may:calendar.edit');
                Route::put('schedule/{block}', [TimetableController::class, 'update'])->whereUuid('block')->middleware('may:calendar.edit');
                Route::delete('schedule/{block}', [TimetableController::class, 'destroy'])->whereUuid('block')->middleware('may:calendar.edit');
                Route::get('campuses', [CampusController::class, 'index']);
            });
            Route::middleware('person:COORDINATOR')->prefix('campuses')->group(function (): void {
                Route::post('/', [CampusController::class, 'store'])->middleware('may:institution.manage');
                Route::put('{campus}', [CampusController::class, 'update'])->whereUuid('campus')->middleware('may:institution.manage');
                Route::delete('{campus}', [CampusController::class, 'destroy'])->whereUuid('campus')->middleware('may:institution.manage');
            });
            Route::middleware('person:COORDINATOR')->prefix('student-cards')->group(function (): void {
                Route::post('/', [StudentCardController::class, 'prepare'])->middleware('may:people.manage');
                Route::post('{card}/renew', [StudentCardController::class, 'renew'])->whereUuid('card')->middleware('may:people.manage');
                Route::delete('{card}', [StudentCardController::class, 'revoke'])->whereUuid('card')->middleware('may:people.manage');
            });
            Route::middleware('person:TEACHER,COORDINATOR')->post('attendance/scan', [StudentCardController::class, 'scan'])->middleware('may:attendance.take');
            Route::middleware('person:STUDENT')->get('learn/courses/{course}/attendance', [AttendanceController::class, 'mine'])->whereUuid('course');
            Route::middleware('person:STUDENT')->prefix('learn/attendance')->group(function (): void {
                Route::get('/', [SessionController::class, 'open']);
                Route::post('{sheet}', [SessionController::class, 'mark'])->whereUuid('sheet');
            });
            Route::middleware('person:TEACHER,COORDINATOR')->group(function (): void {
                Route::get('courses/{course}/attendance', [AttendanceController::class, 'index'])->whereUuid('course')->middleware('may:attendance.take,reports.view');
                Route::get('courses/{course}/attendance/new', [AttendanceController::class, 'blank'])->whereUuid('course')->middleware('may:attendance.take,reports.view');
                Route::put('courses/{course}/attendance', [AttendanceController::class, 'save'])->whereUuid('course')->middleware('may:attendance.take');
                Route::get('courses/{course}/attendance/sessions/new', [SessionController::class, 'blank'])->whereUuid('course');
                Route::post('courses/{course}/attendance/sessions', [SessionController::class, 'store'])->whereUuid('course')->middleware('may:attendance.take');
                Route::put('attendance/{sheet}/session', [SessionController::class, 'update'])->whereUuid('sheet')->middleware('may:attendance.take');
                Route::get('attendance/{sheet}/code', [SessionController::class, 'code'])->whereUuid('sheet')->middleware('may:attendance.take');
                Route::get('attendance/{sheet}', [AttendanceController::class, 'show'])->whereUuid('sheet')->middleware('may:attendance.take,reports.view');
                Route::delete('attendance/{sheet}', [AttendanceController::class, 'destroy'])->whereUuid('sheet')->middleware('may:attendance.take');
                Route::post('attendance/{sheet}/excuses/{student}', [AttendanceController::class, 'decide'])->whereUuid(['sheet', 'student'])->middleware('may:attendance.take');
            });
        });
    }
}
