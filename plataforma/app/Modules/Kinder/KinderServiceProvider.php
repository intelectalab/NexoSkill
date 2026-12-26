<?php

declare(strict_types=1);

namespace App\Modules\Kinder;

use App\Modules\Kinder\Application\Contracts\ChildDays;
use App\Modules\Kinder\Application\DayBook;
use App\Modules\Kinder\Http\KinderController;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** Lo que una docente de kinder cuenta a las familias: la agenda del día y los avances por área. */
final class KinderServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(ChildDays::class, DayBook::class);
    }

    public function boot(): void
    {
        Route::get('api/v1/kinder/today', [KinderController::class, 'today'])->middleware(['institution', 'person:TEACHER,COORDINATOR']);
        Route::prefix('api/v1/courses/{course}')->whereUuid('course')->middleware(['institution', 'person:TEACHER,COORDINATOR'])->group(function (): void {
            Route::get('day', [KinderController::class, 'day']);
            Route::put('day', [KinderController::class, 'save'])->middleware('may:attendance.take');
            Route::get('areas', [KinderController::class, 'areas']);
            Route::put('areas/{student}', [KinderController::class, 'assess'])->whereUuid('student')->middleware('may:attendance.take');
        });
    }
}
