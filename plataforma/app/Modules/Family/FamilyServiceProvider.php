<?php

declare(strict_types=1);

namespace App\Modules\Family;

use App\Modules\Family\Http\FamilyController;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** Lo que una familia ve de sus hijos. Solo mira; lo único que manda es el motivo de una falta, que decide el docente, y si quiere avisos de su asistencia. */
final class FamilyServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        Route::prefix('api/v1/family')->middleware(['institution', 'person:PARENT'])->group(function (): void {
            Route::get('/', [FamilyController::class, 'index']);
            Route::prefix('{student}')->whereUuid('student')->group(function (): void {
                Route::get('/', [FamilyController::class, 'show']);
                Route::get('attendance', [FamilyController::class, 'attendance']);
                Route::put('attendance/news', [FamilyController::class, 'hear']);
                Route::get('schedule', [FamilyController::class, 'schedule']);
                Route::get('calendar', [FamilyController::class, 'calendar']);
                Route::post('attendance/{sheet}/excuse', [FamilyController::class, 'excuse'])->whereUuid('sheet');
                Route::get('courses/{course}', [FamilyController::class, 'course'])->whereUuid('course');
            });
        });
    }
}
