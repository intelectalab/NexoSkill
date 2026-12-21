<?php

declare(strict_types=1);

namespace App\Modules\Questions;

use App\Modules\Questions\Application\Contracts\ActivityRunner;
use App\Modules\Questions\Application\Contracts\QuestionCatalog;
use App\Modules\Questions\Application\QuestionList;
use App\Modules\Questions\Application\RunActivity;
use App\Modules\Questions\Http\AudioController;
use App\Modules\Questions\Http\BankController;
use App\Modules\Questions\Http\ImageController;
use App\Modules\Questions\Http\QuestionController;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** Banco de preguntas y motor de actividades. El alumno no tiene rutas aquí: llega por su curso. */
final class QuestionsServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(QuestionCatalog::class, QuestionList::class);
        $this->app->bind(ActivityRunner::class, RunActivity::class);
    }

    public function boot(): void
    {
        Route::prefix('api/v1')->middleware(['institution', 'person:STUDENT,TEACHER'])->get('recordings/{file}', [AudioController::class, 'recording'])->whereUuid('file');

        Route::prefix('api/v1')->middleware(['institution', 'person:TEACHER,COORDINATOR'])->group(function (): void {
            Route::get('bank', [BankController::class, 'general']);
            Route::prefix('courses/{course}/bank')->whereUuid('course')->group(function (): void {
                Route::get('/', [BankController::class, 'course']);
                Route::post('questions', [BankController::class, 'bring']);
                Route::delete('questions/{question}', [BankController::class, 'takeOut'])->whereUuid('question');
            });
            Route::prefix('banks/{bank}')->whereUuid('bank')->group(function (): void {
                Route::post('topics', [BankController::class, 'addTopic']);
                Route::get('questions', [QuestionController::class, 'index']);
                Route::post('questions', [QuestionController::class, 'store']);
            });
            Route::put('topics/{topic}', [BankController::class, 'updateTopic'])->whereUuid('topic');
            Route::delete('topics/{topic}', [BankController::class, 'deleteTopic'])->whereUuid('topic');

            Route::get('question-audio/{file}', [AudioController::class, 'question'])->whereUuid('file');
            Route::get('images', [ImageController::class, 'index']);
            Route::post('images', [ImageController::class, 'store'])->middleware('throttle:uploads');
            Route::put('images/{image}', [ImageController::class, 'update'])->whereUuid('image');
            Route::delete('images/{image}', [ImageController::class, 'destroy'])->whereUuid('image');
            Route::post('questions/preview', [QuestionController::class, 'preview']);
            Route::prefix('questions/{question}')->whereUuid('question')->group(function (): void {
                Route::get('/', [QuestionController::class, 'show']);
                Route::put('/', [QuestionController::class, 'update']);
                Route::delete('/', [QuestionController::class, 'destroy']);
                Route::post('restore', [QuestionController::class, 'restore']);
                Route::post('general', [QuestionController::class, 'makeGeneral']);
            });
        });
    }
}
