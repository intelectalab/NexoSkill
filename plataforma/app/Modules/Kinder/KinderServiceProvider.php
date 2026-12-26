<?php

declare(strict_types=1);

namespace App\Modules\Kinder;

use App\Modules\Kinder\Application\Contracts\ChildDays;
use App\Modules\Kinder\Application\DayBook;
use App\Modules\Kinder\Http\GamesController;
use App\Modules\Kinder\Http\HomeGamesController;
use App\Modules\Kinder\Http\KinderController;
use App\Modules\Kinder\Http\RoomGamesController;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** El jardín: la agenda del día y los avances que la docente cuenta a las familias, y los juegos listos de los niños. */
final class KinderServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(ChildDays::class, DayBook::class);
    }

    public function boot(): void
    {
        Route::get('api/v1/kinder/today', [KinderController::class, 'today'])->middleware(['institution', 'person:TEACHER,COORDINATOR']);
        Route::prefix('api/v1/learn/games')->middleware(['institution', 'person:STUDENT'])->group(function (): void {
            Route::get('/', [GamesController::class, 'show']);
            Route::post('/', [GamesController::class, 'finish']);
            Route::post('time', [GamesController::class, 'beat']);
        });
        Route::prefix('api/v1/classrooms/{classroom}/games')->whereUuid('classroom')->middleware(['institution', 'person:TEACHER,COORDINATOR'])->group(function (): void {
            Route::get('/', [RoomGamesController::class, 'index']);
            Route::post('/', [RoomGamesController::class, 'store'])->middleware('may:attendance.take');
            Route::delete('{task}', [RoomGamesController::class, 'destroy'])->whereUuid('task')->middleware('may:attendance.take');
        });
        Route::prefix('api/v1/family/{student}/games')->whereUuid('student')->middleware(['institution', 'person:PARENT'])->group(function (): void {
            Route::get('/', [HomeGamesController::class, 'show']);
            Route::put('limit', [HomeGamesController::class, 'limit']);
        });
        Route::prefix('api/v1/courses/{course}')->whereUuid('course')->middleware(['institution', 'person:TEACHER,COORDINATOR'])->group(function (): void {
            Route::get('day', [KinderController::class, 'day']);
            Route::put('day', [KinderController::class, 'save'])->middleware('may:attendance.take');
            Route::get('areas', [KinderController::class, 'areas']);
            Route::put('areas/{student}', [KinderController::class, 'assess'])->whereUuid('student')->middleware('may:attendance.take');
        });
    }
}
