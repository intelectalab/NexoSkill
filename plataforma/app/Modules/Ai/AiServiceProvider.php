<?php

declare(strict_types=1);

namespace App\Modules\Ai;

use App\Modules\Ai\Application\Accounts;
use App\Modules\Ai\Application\AiProvider;
use App\Modules\Ai\Application\Contracts\AiAccess;
use App\Modules\Ai\Application\TendCredits;
use App\Modules\Ai\Http\CourseWriterController;
use App\Modules\Ai\Http\CreditController;
use App\Modules\Ai\Http\ExamReaderController;
use App\Modules\Ai\Http\OwnKeyController;
use App\Modules\Ai\Http\TutorController;
use App\Modules\Ai\Http\WriterController;
use App\Modules\Ai\Infrastructure\AnthropicProvider;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** Crear con IA: los créditos de cada institución y lo que se escribe con ellos. El alumno solo ve la ayuda para estudiar, si su institución la enciende. */
final class AiServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(AiProvider::class, AnthropicProvider::class);
        $this->app->bind(AiAccess::class, Accounts::class);
        $this->callAfterResolving(Schedule::class, function (Schedule $schedule): void {
            $schedule->job(new TendCredits)->everyFiveMinutes();
            $schedule->job(new TendCredits(daily: true))->dailyAt('05:20');
        });
    }

    public function boot(): void
    {
        Route::prefix('api/v1/ai')->middleware(['institution', 'person:TEACHER,COORDINATOR'])->group(function (): void {
            Route::get('credits', [CreditController::class, 'show']);
            Route::post('credits/requests', [CreditController::class, 'ask'])->middleware(['person:TEACHER', 'throttle:10,60']);
            Route::middleware(['person:COORDINATOR', 'may:institution.manage'])->group(function (): void {
                Route::post('credits/requests/{asked}/answer', [CreditController::class, 'answer'])->whereUuid('asked');
                Route::put('credits/settings', [CreditController::class, 'configure']);
            });
            Route::post('questions', [WriterController::class, 'questions'])->middleware(['may:bank.edit', 'throttle:40,1']);
            Route::post('read', ExamReaderController::class)->middleware(['may:bank.edit', 'throttle:60,1']);
            Route::get('jobs/{job}', [WriterController::class, 'show'])->whereUuid('job');
            Route::post('jobs/{job}/questions', [WriterController::class, 'keep'])->whereUuid('job')->middleware('may:bank.edit');

            Route::middleware('may:courses.edit')->group(function (): void {
                Route::post('materials', [WriterController::class, 'material'])->middleware('throttle:40,1');
                Route::get('course', [CourseWriterController::class, 'show']);
                Route::post('course', [CourseWriterController::class, 'start'])->middleware(['may:courses.create', 'throttle:20,1']);
                Route::post('course/example', [CourseWriterController::class, 'example'])->middleware('throttle:20,1');
                Route::post('course/write', [CourseWriterController::class, 'write'])->middleware('throttle:20,1');
                Route::post('course/retry', [CourseWriterController::class, 'retry'])->middleware('throttle:20,1');
                Route::post('course/finish', [CourseWriterController::class, 'finish'])->middleware('may:courses.create');
                Route::delete('course', [CourseWriterController::class, 'discard']);
                Route::get('courses/{course}/review', [CourseWriterController::class, 'review'])->whereUuid('course');
                Route::post('review/{item}', [CourseWriterController::class, 'approve'])->whereUuid('item');
                Route::delete('review/{item}', [CourseWriterController::class, 'reject'])->whereUuid('item');
            });
        });
        // Aparte de lo de arriba: aquí solo entra quien estudia
        Route::prefix('api/v1/ai/tutor')->middleware(['institution', 'person:STUDENT'])->group(function (): void {
            Route::get('/', [TutorController::class, 'state']);
            Route::post('/', [TutorController::class, 'ask'])->middleware('throttle:10,1');
            Route::get('jobs/{job}', [TutorController::class, 'show'])->whereUuid('job');
        });
        Route::prefix('api/v1/institution/ai-key')->middleware(['institution', 'person:COORDINATOR', 'may:institution.manage'])->group(function (): void {
            Route::get('/', [OwnKeyController::class, 'show']);
            Route::put('/', [OwnKeyController::class, 'connect'])->middleware('throttle:10,10');
            Route::delete('/', [OwnKeyController::class, 'disconnect']);
        });
        Route::prefix('api/v1/institution/credits')->middleware(['institution', 'person:COORDINATOR', 'may:institution.manage'])->group(function (): void {
            Route::get('/', [CreditController::class, 'shop']);
            Route::post('/', [CreditController::class, 'buy'])->middleware('throttle:10,60');
        });
        // En la cuenta personal de un docente, los compra su dueño
        Route::prefix('api/v1/teacher/credits')->middleware(['institution', 'person:TEACHER', 'personal'])->group(function (): void {
            Route::get('/', [CreditController::class, 'shop']);
            Route::post('/', [CreditController::class, 'buy'])->middleware('throttle:10,60');
        });
    }
}
