<?php

declare(strict_types=1);

namespace App\Modules\Support;

use App\Modules\Support\Application\ComplaintMail;
use App\Modules\Support\Application\WatchTickets;
use App\Modules\Support\Http\ComplaintController;
use App\Modules\Support\Http\DeskController;
use App\Modules\Support\Http\TicketController;
use App\Shared\Outbox\OutboxHandler;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Console\Scheduling\Schedule;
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
        $this->callAfterResolving(Schedule::class, fn (Schedule $schedule) => $schedule->job(new WatchTickets)->everyFiveMinutes());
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
                Route::get('help', [TicketController::class, 'help']);
                Route::get('choices', [TicketController::class, 'choices']);
                Route::get('{ticket}', [TicketController::class, 'show'])->whereUuid('ticket');
                Route::post('{ticket}', [TicketController::class, 'add'])->whereUuid('ticket')->middleware('throttle:support');
                Route::post('{ticket}/solved', [TicketController::class, 'solved'])->whereUuid('ticket');
                Route::post('{ticket}/visit', [TicketController::class, 'decideVisit'])->whereUuid('ticket');
                Route::delete('{ticket}/visit', [TicketController::class, 'closeVisit'])->whereUuid('ticket');
                Route::post('{ticket}/rating', [TicketController::class, 'rate'])->whereUuid('ticket');
            });

            Route::middleware(['person:COORDINATOR', 'may:support.manage'])->group(function (): void {
                Route::get('complaints', [ComplaintController::class, 'index']);
                Route::post('complaints/{complaint}/answer', [ComplaintController::class, 'answer'])->whereUuid('complaint');

                Route::prefix('support/desk')->group(function (): void {
                    Route::get('/', [DeskController::class, 'index']);
                    Route::post('/', [DeskController::class, 'take'])->middleware('throttle:support');
                    Route::get('recent', [TicketController::class, 'recent']);
                    Route::get('report', [DeskController::class, 'report']);
                    Route::get('people', [DeskController::class, 'people']);
                    Route::get('courses', [DeskController::class, 'courses']);
                    Route::get('setup', [DeskController::class, 'setup']);
                    Route::post('setup/areas', [DeskController::class, 'saveArea']);
                    Route::put('setup/areas/{area}', [DeskController::class, 'saveArea'])->whereUuid('area');
                    Route::delete('setup/areas/{area}', [DeskController::class, 'removeArea'])->whereUuid('area');
                    Route::put('setup/people/{person}', [DeskController::class, 'away'])->whereUuid('person');
                    Route::put('setup/holidays', [DeskController::class, 'saveHolidays']);
                    Route::post('setup/replies', [DeskController::class, 'saveReply']);
                    Route::put('setup/replies/{reply}', [DeskController::class, 'saveReply'])->whereUuid('reply');
                    Route::delete('setup/replies/{reply}', [DeskController::class, 'removeReply'])->whereUuid('reply');
                    Route::get('{ticket}', [DeskController::class, 'show'])->whereUuid('ticket');
                    Route::post('{ticket}', [DeskController::class, 'say'])->whereUuid('ticket')->middleware('throttle:support');
                    Route::put('{ticket}', [DeskController::class, 'change'])->whereUuid('ticket');
                    Route::post('{ticket}/merge', [DeskController::class, 'merge'])->whereUuid('ticket');
                });
            });
        });
    }
}
