<?php

declare(strict_types=1);

namespace App\Modules\Reports;

use App\Modules\Reports\Http\ReportController;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** Avance y riesgo, y el informe de cada curso. No tiene tablas: lee de los demás. */
final class ReportsServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        Route::prefix('api/v1')->middleware(['institution', 'person:TEACHER,COORDINATOR'])->group(function (): void {
            Route::get('follow-up', [ReportController::class, 'followUp'])->middleware('may:reports.view');
            Route::get('courses/{course}/report', [ReportController::class, 'course'])->whereUuid('course')->middleware('may:reports.view');
            Route::get('courses/{course}/report/{item}', [ReportController::class, 'item'])->whereUuid(['course', 'item'])->middleware('may:reports.view');
        });
    }
}
