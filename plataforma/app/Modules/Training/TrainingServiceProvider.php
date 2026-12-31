<?php

declare(strict_types=1);

namespace App\Modules\Training;

use App\Modules\Training\Application\RemindTraining;
use App\Modules\Training\Http\AreaController;
use App\Modules\Training\Http\AssignmentController;
use App\Modules\Training\Http\MyTrainingController;
use App\Modules\Training\Http\RecordController;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** Cursos asignados con fecha límite, y cuánto cumple cada área. */
final class TrainingServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->callAfterResolving(Schedule::class, fn (Schedule $schedule) => $schedule->job(new RemindTraining)->dailyAt('08:15')->timezone('America/Lima'));
    }

    public function boot(): void
    {
        Route::prefix('api/v1/training')->middleware('institution')->group(function (): void {
            Route::middleware('person:STUDENT')->group(function (): void {
                Route::get('mine', [MyTrainingController::class, 'show']);
                Route::post('mine/{course}/renew', [MyTrainingController::class, 'renew'])->whereUuid('course');
            });
            // Lleva documentos de identidad: solo quien administra y puede ver los informes
            Route::middleware(['person:COORDINATOR', 'may:reports.view'])->group(function (): void {
                Route::get('record', [RecordController::class, 'show']);
                Route::get('record/file', [RecordController::class, 'file'])->middleware('throttle:20,1');
            });
            Route::middleware(['person:COORDINATOR', 'may:courses.enroll'])->group(function (): void {
                Route::get('assignments', [AssignmentController::class, 'index']);
                Route::post('assignments', [AssignmentController::class, 'store']);
                Route::delete('assignments/{assignment}', [AssignmentController::class, 'destroy'])->whereUuid('assignment');
                Route::post('assignments/{assignment}/remind', [AssignmentController::class, 'remind'])->whereUuid('assignment');
                Route::get('report', [AreaController::class, 'report']);
                Route::get('areas', [AreaController::class, 'index']);
                Route::post('areas', [AreaController::class, 'save']);
                Route::prefix('areas/{area}')->whereUuid('area')->group(function (): void {
                    Route::put('/', [AreaController::class, 'save']);
                    Route::delete('/', [AreaController::class, 'destroy']);
                    Route::get('members', [AreaController::class, 'members']);
                    Route::post('members', [AreaController::class, 'addMembers']);
                    Route::delete('members/{person}', [AreaController::class, 'removeMember'])->whereUuid('person');
                });
            });
        });
    }
}
