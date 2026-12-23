<?php

declare(strict_types=1);

namespace App\Modules\Family;

use App\Modules\Family\Http\FamilyController;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** Lo que una familia ve de sus hijos. Solo mira: aquí no hay ninguna ruta que escriba. */
final class FamilyServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        Route::prefix('api/v1/family')->middleware(['institution', 'person:PARENT'])->group(function (): void {
            Route::get('/', [FamilyController::class, 'index']);
            Route::prefix('{student}')->whereUuid('student')->group(function (): void {
                Route::get('/', [FamilyController::class, 'show']);
                Route::get('attendance', [FamilyController::class, 'attendance']);
                Route::get('courses/{course}', [FamilyController::class, 'course'])->whereUuid('course');
            });
        });
    }
}
