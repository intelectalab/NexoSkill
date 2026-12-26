<?php

declare(strict_types=1);

namespace App\Modules\Support;

use App\Modules\Support\Application\ComplaintMail;
use App\Modules\Support\Http\ComplaintController;
use App\Modules\Support\Http\TicketController;
use App\Shared\Outbox\OutboxHandler;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** Consultas y Libro de Reclamaciones de una institución. Lo que atiende NexoSkill está en Platform. */
final class SupportServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->tag(ComplaintMail::class, OutboxHandler::TAG);
    }

    public function boot(): void
    {
        RateLimiter::for('support', fn (Request $request): Limit => Limit::perMinute(20)->by('support|'.$request->session()->getId()));
        // Sin cuenta y con un correo de por medio: ni para llenar el libro ni para molestar a otra persona
        RateLimiter::for('complaints', fn (Request $request): array => [
            Limit::perHour(20)->by('complaints|'.$request->ip()),
            Limit::perDay(5)->by('complaints|'.mb_strtolower($request->string('email')->trim()->value() ?: (string) $request->ip())),
        ]);

        Route::prefix('api/v1')->middleware('institution')->group(function (): void {
            Route::post('complaints', [ComplaintController::class, 'store'])->middleware('throttle:complaints');

            Route::prefix('support')->middleware('person:STUDENT,TEACHER,COORDINATOR,PARENT')->group(function (): void {
                Route::get('/', [TicketController::class, 'index']);
                Route::post('/', [TicketController::class, 'store'])->middleware('throttle:support');
                Route::get('{ticket}', [TicketController::class, 'show'])->whereUuid('ticket');
                Route::post('{ticket}', [TicketController::class, 'add'])->whereUuid('ticket')->middleware('throttle:support');
                Route::post('{ticket}/solved', [TicketController::class, 'solved'])->whereUuid('ticket');
            });

            Route::middleware(['person:COORDINATOR', 'may:support.manage'])->group(function (): void {
                Route::get('complaints', [ComplaintController::class, 'index']);
                Route::post('complaints/{complaint}/answer', [ComplaintController::class, 'answer'])->whereUuid('complaint');

                Route::get('support/desk', [TicketController::class, 'desk']);
                Route::get('support/desk/recent', [TicketController::class, 'recent']);
                Route::prefix('support/desk/{ticket}')->whereUuid('ticket')->group(function (): void {
                    Route::get('/', [TicketController::class, 'open']);
                    Route::post('/', [TicketController::class, 'answer'])->middleware('throttle:support');
                    Route::put('/', [TicketController::class, 'prioritize']);
                    Route::post('close', [TicketController::class, 'close']);
                });
            });
        });
    }
}
