<?php

declare(strict_types=1);

namespace App\Modules\Reports;

use App\Modules\Reports\Application\Contracts\NeedsAttention;
use App\Modules\Reports\Application\FollowUp;
use App\Modules\Reports\Http\AttendanceReportController;
use App\Modules\Reports\Http\DataController;
use App\Modules\Reports\Http\InsightController;
use App\Modules\Reports\Http\PanelController;
use App\Modules\Reports\Http\ReportController;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** Avance y riesgo, y el informe de cada curso. De los demás solo lee; suyo es el orden del panel de cada quien. */
final class ReportsServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(NeedsAttention::class, FollowUp::class);
    }

    public function boot(): void
    {
        Route::get('api/v1/institution/data', DataController::class)->middleware(['institution', 'person:COORDINATOR', 'may:institution.manage', 'may:people.manage', 'may:reports.view', 'throttle:6,1']);
        Route::prefix('api/v1')->middleware(['institution', 'person:TEACHER,COORDINATOR'])->group(function (): void {
            Route::get('follow-up', [ReportController::class, 'followUp'])->middleware('may:reports.view');
            Route::get('follow-up/people', [ReportController::class, 'find'])->middleware('may:reports.view');
            Route::post('follow-up/remind', [ReportController::class, 'remindAll'])->middleware(['may:reports.view', 'may:announcements.send', 'throttle:announcements']);
            Route::post('follow-up/{student}/remind', [ReportController::class, 'remind'])->whereUuid('student')->middleware(['may:reports.view', 'may:announcements.send']);
            Route::get('panel', [PanelController::class, 'show'])->middleware('may:reports.view');
            Route::get('panel/visits', [PanelController::class, 'visits'])->middleware('may:reports.view');
            Route::get('panel/institution', [PanelController::class, 'institution'])->middleware(['person:COORDINATOR', 'may:reports.view']);
            Route::get('panel/layout', [PanelController::class, 'layout']);
            Route::put('panel/layout', [PanelController::class, 'arrange']);
            Route::get('courses/{course}/report', [ReportController::class, 'course'])->whereUuid('course')->middleware('may:reports.view');
            Route::get('courses/{course}/report/grid', [ReportController::class, 'grid'])->whereUuid('course')->middleware('may:reports.view');
            Route::get('courses/{course}/report/questions', [InsightController::class, 'questions'])->whereUuid('course')->middleware('may:reports.view');
            Route::get('courses/{course}/report/questions/{question}', [InsightController::class, 'people'])->whereUuid(['course', 'question'])->middleware('may:reports.view');
            Route::get('courses/{course}/report/grades', [InsightController::class, 'grades'])->whereUuid('course')->middleware('may:reports.view');
            // La ve quien pasa lista, que la necesita ahí mismo, o quien mira los informes
            Route::get('courses/{course}/report/attendance', [AttendanceReportController::class, 'course'])->whereUuid('course')->middleware('may:attendance.take,reports.view');
            Route::get('courses/{course}/report/attendance/export', [AttendanceReportController::class, 'courseSheet'])->whereUuid('course')->middleware(['may:attendance.take,reports.view', 'throttle:20,1']);
            Route::get('reports/attendance', [AttendanceReportController::class, 'index'])->middleware('may:reports.view');
            Route::get('reports/attendance/export', [AttendanceReportController::class, 'sheet'])->middleware(['may:reports.view', 'throttle:20,1']);
            Route::get('reports/attendance/months', [AttendanceReportController::class, 'months'])->middleware(['may:reports.view', 'throttle:20,1']);
            Route::get('reports/courses', [InsightController::class, 'courses'])->middleware('may:reports.view');
            Route::get('courses/{course}/report/{item}', [ReportController::class, 'item'])->whereUuid(['course', 'item'])->middleware('may:reports.view');
        });
    }
}
