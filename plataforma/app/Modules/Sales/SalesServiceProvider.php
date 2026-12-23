<?php

declare(strict_types=1);

namespace App\Modules\Sales;

use App\Modules\Sales\Http\CatalogController;
use App\Modules\Sales\Http\SalesController;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** Los cursos que una institución le vende a sus alumnos. */
final class SalesServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        RateLimiter::for('purchases', fn (Request $request): Limit => Limit::perMinute(20)->by('purchases|'.$request->session()->getId()));

        Route::prefix('api/v1')->middleware('institution')->group(function (): void {
            Route::middleware('person:STUDENT')->group(function (): void {
                Route::get('catalog', [CatalogController::class, 'index']);
                Route::post('catalog/{course}', [CatalogController::class, 'buy'])->whereUuid('course')->middleware('throttle:purchases');
                Route::get('purchases', [CatalogController::class, 'purchases']);
                Route::post('purchases/{order}/payment', [CatalogController::class, 'report'])->whereUuid('order')->middleware('throttle:purchases');
                Route::post('purchases/{order}/cancel', [CatalogController::class, 'cancel'])->whereUuid('order');
            });

            Route::prefix('sales')->middleware(['person:COORDINATOR', 'may:sales.manage'])->group(function (): void {
                Route::get('/', [SalesController::class, 'index']);
                Route::post('/', [SalesController::class, 'store']);
                Route::get('offers', [SalesController::class, 'offers']);
                Route::put('offers/{course}', [SalesController::class, 'price'])->whereUuid('course');
                Route::put('instructions', [SalesController::class, 'explain']);
                Route::prefix('{order}')->whereUuid('order')->group(function (): void {
                    Route::post('confirm', [SalesController::class, 'confirm']);
                    Route::post('reject', [SalesController::class, 'reject']);
                    Route::post('annul', [SalesController::class, 'annul']);
                });
            });
        });
    }
}
