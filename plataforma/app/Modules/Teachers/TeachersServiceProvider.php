<?php

declare(strict_types=1);

namespace App\Modules\Teachers;

use App\Modules\Teachers\Http\PresentationController;
use App\Modules\Teachers\Http\StartController;
use App\Modules\Teachers\Http\TransferController;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** La cuenta personal de un docente: sus primeros pasos, presentarla a su institución y llevar allí sus cursos. */
final class TeachersServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        RateLimiter::for('presentation', fn (Request $request): Limit => Limit::perMinute(60)->by("presentation|{$request->ip()}"));
        RateLimiter::for('presentation-answer', fn (Request $request): Limit => Limit::perHour(10)->by("presentation-answer|{$request->ip()}"));

        Route::prefix('api/v1')->middleware('institution')->group(function (): void {
            Route::post('presentation/look', [PresentationController::class, 'look'])->middleware('throttle:presentation');
            Route::post('presentation/answer', [PresentationController::class, 'answer'])->middleware('throttle:presentation-answer');

            Route::middleware(['person:TEACHER', 'personal'])->group(function (): void {
                Route::get('teacher/start', StartController::class);
                Route::get('presentations', [PresentationController::class, 'index']);
                Route::post('presentations', [PresentationController::class, 'store'])->middleware('throttle:20,1');
                Route::get('presentations/preview/{course}', [PresentationController::class, 'preview'])->whereUuid('course');
                Route::delete('presentations/{presentation}', [PresentationController::class, 'destroy'])->whereUuid('presentation');
                Route::get('transfers', [TransferController::class, 'mine']);
                Route::post('transfers', [TransferController::class, 'ask'])->middleware('throttle:10,1');
            });
            Route::get('transfers/personal', [TransferController::class, 'personal'])->middleware('person:TEACHER');
            Route::middleware(['person:COORDINATOR', 'may:courses.edit'])->group(function (): void {
                Route::get('transfers/received', [TransferController::class, 'received']);
                Route::post('transfers/{transfer}/decision', [TransferController::class, 'decide'])->whereUuid('transfer');
            });
        });
    }
}
