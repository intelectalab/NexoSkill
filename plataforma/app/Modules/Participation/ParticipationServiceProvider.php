<?php

declare(strict_types=1);

namespace App\Modules\Participation;

use App\Modules\Participation\Application\ClassSchedule;
use App\Modules\Participation\Application\Contracts\ForumActivity;
use App\Modules\Participation\Application\Contracts\LiveClasses;
use App\Modules\Participation\Application\Contracts\SharedItems;
use App\Modules\Participation\Application\ForumPosts;
use App\Modules\Participation\Application\ItemSetup;
use App\Modules\Participation\Http\CommentController;
use App\Modules\Participation\Http\FormFileController;
use App\Modules\Participation\Http\ForumController;
use App\Modules\Participation\Http\GlossaryController;
use App\Modules\Participation\Http\LiveClassController;
use App\Modules\Participation\Http\SurveyController;
use App\Modules\Participation\Http\VideoController;
use App\Modules\Participation\Http\VoteController;
use App\Modules\Participation\Http\WallController;
use Closure;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** Foro, muro, elección, encuesta, glosario, video con preguntas y clase en vivo. */
final class ParticipationServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(SharedItems::class, ItemSetup::class);
        $this->app->bind(ForumActivity::class, ForumPosts::class);
        $this->app->bind(LiveClasses::class, ClassSchedule::class);
    }

    public function boot(): void
    {
        $course = fn (string $prefix, Closure $routes) => Route::prefix("api/v1/courses/{course}/$prefix/{item}")->whereUuid(['course', 'item'])->group($routes);

        // La misma pantalla para el alumno y su docente: Rooms decide quién entra y qué puede
        Route::middleware(['institution', 'person:STUDENT,TEACHER,COORDINATOR'])->group(function () use ($course): void {
            $course('forum', function (): void {
                Route::get('/', [ForumController::class, 'index']);
                Route::post('/', [ForumController::class, 'store']);
                Route::post('files', [ForumController::class, 'upload'])->middleware('throttle:uploads');
                Route::prefix('{topic}')->whereUuid(['topic', 'reply'])->group(function (): void {
                    Route::get('/', [ForumController::class, 'show']);
                    Route::put('/', [ForumController::class, 'update']);
                    Route::put('state', [ForumController::class, 'moderate']);
                    Route::put('like', [ForumController::class, 'like']);
                    Route::put('answer', [ForumController::class, 'solve']);
                    Route::post('replies', [ForumController::class, 'reply']);
                    Route::put('replies/{reply}', [ForumController::class, 'updateReply']);
                    Route::put('replies/{reply}/state', [ForumController::class, 'moderateReply']);
                });
            });
            $course('wall', function (): void {
                Route::get('/', [WallController::class, 'index']);
                Route::post('/', [WallController::class, 'store']);
                Route::post('files', [WallController::class, 'upload'])->middleware('throttle:uploads');
                Route::prefix('{post}')->whereUuid('post')->group(function (): void {
                    Route::delete('/', [WallController::class, 'destroy']);
                    Route::post('approve', [WallController::class, 'approve']);
                    Route::put('like', [WallController::class, 'like']);
                    Route::put('column', [WallController::class, 'move']);
                    Route::get('comments', [CommentController::class, 'index']);
                    Route::post('comments', [CommentController::class, 'store']);
                    Route::delete('comments/{comment}', [CommentController::class, 'destroyInWall'])->whereUuid('comment');
                });
            });
            $course('glossary', function (): void {
                Route::get('/', [GlossaryController::class, 'index']);
                Route::post('/', [GlossaryController::class, 'store']);
                Route::post('files', [GlossaryController::class, 'upload'])->middleware('throttle:uploads');
                Route::delete('{entry}', [GlossaryController::class, 'destroy'])->whereUuid('entry');
                Route::post('{entry}/approve', [GlossaryController::class, 'approve'])->whereUuid('entry');
            });
            $course('comments', function (): void {
                Route::get('/', [CommentController::class, 'index']);
                Route::post('/', [CommentController::class, 'store']);
                Route::delete('{comment}', [CommentController::class, 'destroy'])->whereUuid('comment');
            });
            $course('choice', function (): void {
                Route::get('/', [VoteController::class, 'choice']);
                Route::put('/', [VoteController::class, 'vote']);
            });
            $course('survey', function (): void {
                Route::get('/', [SurveyController::class, 'show']);
                Route::post('/', [SurveyController::class, 'answer']);
                Route::post('files', [SurveyController::class, 'upload'])->middleware('throttle:uploads');
            });
            $course('class', function (): void {
                Route::get('/', [LiveClassController::class, 'show']);
                Route::get('join', [LiveClassController::class, 'join']);
                Route::get('recording', [LiveClassController::class, 'recording']);
            });
        });

        // Lo que solo hace quien edita el curso
        Route::middleware(['institution', 'person:TEACHER,COORDINATOR'])->group(function () use ($course): void {
            $course('survey', function (): void {
                Route::get('export', [SurveyController::class, 'export']);
                Route::get('comparable', [SurveyController::class, 'comparable']);
                Route::get('compare/{other}/{otherItem}', [SurveyController::class, 'compare'])->whereUuid(['other', 'otherItem']);
            });
            Route::get('api/v1/survey-template', [FormFileController::class, 'template']);
            Route::prefix('api/v1/courses/{course}/form-files')->whereUuid('course')->middleware('may:courses.edit')->group(function (): void {
                Route::post('survey', [FormFileController::class, 'survey']);
                Route::post('glossary', [FormFileController::class, 'glossary']);
            });
        });

        // Resolver el video es del alumno; el docente lo ve en el editor
        Route::middleware(['institution', 'person:STUDENT'])->group(function () use ($course): void {
            $course('video', function (): void {
                Route::get('/', [VideoController::class, 'show']);
                Route::put('progress', [VideoController::class, 'progress']);
                Route::post('again', [VideoController::class, 'again']);
                Route::post('pauses/{pause}', [VideoController::class, 'answer'])->whereUuid('pause');
                Route::post('pauses/{pause}/recording', [VideoController::class, 'record'])->whereUuid('pause')->middleware('throttle:uploads');
            });
        });
    }
}
