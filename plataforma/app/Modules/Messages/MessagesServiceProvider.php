<?php

declare(strict_types=1);

namespace App\Modules\Messages;

use App\Modules\Messages\Http\MessageController;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** Mensajes entre las familias y la institución. Los alumnos no escriben aquí. */
final class MessagesServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        RateLimiter::for('messages', fn (Request $request): Limit => Limit::perMinute(20)->by('messages|'.$request->session()->getId()));

        Route::prefix('api/v1/messages')->middleware(['institution', 'person:TEACHER,COORDINATOR,PARENT'])->group(function (): void {
            Route::get('/', [MessageController::class, 'index']);
            Route::get('contacts', [MessageController::class, 'contacts']);
            Route::get('{thread}', [MessageController::class, 'show'])->whereUuid('thread');
            Route::middleware('throttle:messages')->group(function (): void {
                Route::post('/', [MessageController::class, 'store'])->middleware('may:messages.send');
                Route::post('{thread}', [MessageController::class, 'reply'])->whereUuid('thread')->middleware('may:messages.send');
            });
        });
    }
}
