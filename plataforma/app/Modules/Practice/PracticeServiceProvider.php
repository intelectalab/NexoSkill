<?php

declare(strict_types=1);

namespace App\Modules\Practice;

use App\Modules\Practice\Application\Contracts\LevelTests;
use App\Modules\Practice\Application\Contracts\OwnPractice;
use App\Modules\Practice\Application\Contracts\WeakTopics;
use App\Modules\Practice\Application\PlacementTests;
use App\Modules\Practice\Application\ReadOwnPractice;
use App\Modules\Practice\Application\ReadWeakTopics;
use App\Modules\Practice\Http\PracticeController;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** Practicar por niveles, los errores por repasar y Mi ruta. Las preguntas las entrega y corrige Questions. */
final class PracticeServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(LevelTests::class, PlacementTests::class);
        $this->app->bind(WeakTopics::class, ReadWeakTopics::class);
        $this->app->bind(OwnPractice::class, ReadOwnPractice::class);
    }

    public function boot(): void
    {
        Route::prefix('api/v1/practice')->middleware(['institution', 'person:STUDENT'])->group(function (): void {
            Route::get('/', [PracticeController::class, 'map']);
            Route::put('topics/{topic}', [PracticeController::class, 'add'])->whereUuid('topic');
            Route::delete('topics/{topic}', [PracticeController::class, 'remove'])->whereUuid('topic');
            Route::post('topics/{topic}/level', [PracticeController::class, 'level'])->whereUuid('topic');
            Route::post('level/{test}/questions/{question}', [PracticeController::class, 'answerLevel'])->whereUuid(['test', 'question']);
            Route::get('errors', [PracticeController::class, 'errors']);
            Route::get('errors/{question}', [PracticeController::class, 'error'])->whereUuid('question');
            Route::get('history', [PracticeController::class, 'history']);
            Route::post('sessions', [PracticeController::class, 'start']);
            Route::post('errors/sessions', [PracticeController::class, 'drill']);
            Route::get('sessions/{practice}', [PracticeController::class, 'show'])->whereUuid('practice');
            Route::post('sessions/{practice}/questions/{question}', [PracticeController::class, 'answer'])->whereUuid(['practice', 'question']);
            Route::post('sessions/{practice}/questions/{question}/pieces', [PracticeController::class, 'piece'])->whereUuid(['practice', 'question']);
        });
    }
}
