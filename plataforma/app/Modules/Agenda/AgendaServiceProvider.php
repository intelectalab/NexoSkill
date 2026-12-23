<?php

declare(strict_types=1);

namespace App\Modules\Agenda;

use App\Modules\Agenda\Application\Attendance;
use App\Modules\Agenda\Application\Contracts\StudentAttendance;
use App\Modules\Agenda\Application\Contracts\WeeklySchedule;
use App\Modules\Agenda\Application\Timetable;
use App\Modules\Agenda\Http\AttendanceController;
use App\Modules\Agenda\Http\CalendarController;
use App\Modules\Agenda\Http\CampusController;
use App\Modules\Agenda\Http\TimetableController;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** El calendario, el horario, las sedes y la asistencia. */
final class AgendaServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(StudentAttendance::class, Attendance::class);
        $this->app->bind(WeeklySchedule::class, Timetable::class);
    }

    public function boot(): void
    {
        Route::prefix('api/v1')->middleware('institution')->group(function (): void {
            Route::middleware('person')->prefix('calendar')->group(function (): void {
                Route::get('/', [CalendarController::class, 'index']);
                Route::post('events', [CalendarController::class, 'store']);
                Route::put('events/{event}', [CalendarController::class, 'update'])->whereUuid('event');
                Route::delete('events/{event}', [CalendarController::class, 'destroy'])->whereUuid('event');
            });
            Route::middleware('person:STUDENT,TEACHER,COORDINATOR')->get('schedule', [TimetableController::class, 'index']);
            Route::middleware('person:COORDINATOR')->get('schedule/teachers', [TimetableController::class, 'teachers']);
            Route::middleware('person:TEACHER,COORDINATOR')->group(function (): void {
                Route::get('schedule/courses', [TimetableController::class, 'courses']);
                Route::post('schedule', [TimetableController::class, 'store']);
                Route::put('schedule/{block}', [TimetableController::class, 'update'])->whereUuid('block');
                Route::delete('schedule/{block}', [TimetableController::class, 'destroy'])->whereUuid('block');
                Route::get('campuses', [CampusController::class, 'index']);
            });
            Route::middleware('person:COORDINATOR')->prefix('campuses')->group(function (): void {
                Route::post('/', [CampusController::class, 'store']);
                Route::put('{campus}', [CampusController::class, 'update'])->whereUuid('campus');
                Route::delete('{campus}', [CampusController::class, 'destroy'])->whereUuid('campus');
            });
            Route::middleware('person:STUDENT')->get('learn/courses/{course}/attendance', [AttendanceController::class, 'mine'])->whereUuid('course');
            Route::middleware('person:TEACHER,COORDINATOR')->group(function (): void {
                Route::get('courses/{course}/attendance', [AttendanceController::class, 'index'])->whereUuid('course');
                Route::get('courses/{course}/attendance/new', [AttendanceController::class, 'blank'])->whereUuid('course');
                Route::put('courses/{course}/attendance', [AttendanceController::class, 'save'])->whereUuid('course');
                Route::get('attendance/{sheet}', [AttendanceController::class, 'show'])->whereUuid('sheet');
                Route::delete('attendance/{sheet}', [AttendanceController::class, 'destroy'])->whereUuid('sheet');
                Route::post('attendance/{sheet}/excuses/{student}', [AttendanceController::class, 'decide'])->whereUuid(['sheet', 'student']);
            });
        });
    }
}
