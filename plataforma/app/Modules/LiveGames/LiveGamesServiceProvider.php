<?php

declare(strict_types=1);

namespace App\Modules\LiveGames;

use App\Modules\LiveGames\Application\Contracts\GameSetup;
use App\Modules\LiveGames\Application\Contracts\PlayedGames;
use App\Modules\LiveGames\Application\GameItem;
use App\Modules\LiveGames\Application\GameSettings;
use App\Modules\LiveGames\Http\GameItemController;
use App\Modules\LiveGames\Http\HostController;
use App\Modules\LiveGames\Http\PlayerController;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** Partidas en vivo: todo el curso juega a la vez. No pone nota. Las preguntas las entrega y corrige Questions. */
final class LiveGamesServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(PlayedGames::class, GameItem::class);
        $this->app->bind(GameSetup::class, GameSettings::class);
    }

    public function boot(): void
    {
        Route::prefix('api/v1')->group(function (): void {
            Route::middleware(['institution', 'person:TEACHER,COORDINATOR'])->group(function (): void {
                Route::get('courses/{course}/live-games', [HostController::class, 'index'])->whereUuid('course');
                // Es llevar la clase, no cambiar el curso: también la abre un asistente
                Route::post('courses/{course}/live-games', [HostController::class, 'store'])->whereUuid('course')->middleware('may:attendance.take');
                // Escribir las preguntas también las guarda en el banco del curso
                Route::prefix('courses/{course}/live-games/written')->whereUuid('course')->middleware(['may:attendance.take', 'may:bank.edit'])->group(function (): void {
                    Route::post('/', [HostController::class, 'storeWritten']);
                    Route::post('check', [HostController::class, 'check'])->middleware('throttle:imports');
                });
                Route::post('courses/{course}/game/{item}/done', [GameItemController::class, 'mark'])->whereUuid(['course', 'item'])->middleware('may:attendance.take');
                Route::prefix('live-games/{game}')->whereUuid('game')->group(function (): void {
                    Route::get('host', [HostController::class, 'show']);
                    Route::post('next', [HostController::class, 'next'])->middleware('may:attendance.take');
                    Route::post('close', [HostController::class, 'close'])->middleware('may:attendance.take');
                    Route::post('finish', [HostController::class, 'finish'])->middleware('may:attendance.take');
                });
            });

            Route::middleware(['institution', 'person:STUDENT'])->prefix('live-games')->group(function (): void {
                Route::get('/', [PlayerController::class, 'index']);
                Route::post('code', [PlayerController::class, 'find']);
                Route::prefix('{game}')->whereUuid('game')->group(function (): void {
                    Route::get('/', [PlayerController::class, 'show']);
                    Route::post('players', [PlayerController::class, 'join']);
                    Route::post('answers', [PlayerController::class, 'answer']);
                });
            });

            // La programada: cada alumno, a su ritmo
            Route::middleware(['institution', 'person:STUDENT'])->prefix('courses/{course}/game/{item}/run')->whereUuid(['course', 'item'])->group(function (): void {
                Route::post('/', [GameItemController::class, 'start']);
                Route::post('answers', [GameItemController::class, 'answer']);
                Route::post('next', [GameItemController::class, 'next']);
            });

            Route::middleware(['institution', 'person:STUDENT,TEACHER,COORDINATOR'])->group(function (): void {
                Route::get('live-games/{game}/channel', [PlayerController::class, 'channel'])->whereUuid('game');
                Route::get('courses/{course}/game/{item}', [GameItemController::class, 'show'])->whereUuid(['course', 'item']);
            });
        });
    }
}
