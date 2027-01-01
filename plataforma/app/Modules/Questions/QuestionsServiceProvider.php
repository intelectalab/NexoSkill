<?php

declare(strict_types=1);

namespace App\Modules\Questions;

use App\Modules\Questions\Application\AnsweredElsewhere;
use App\Modules\Questions\Application\CarryBank;
use App\Modules\Questions\Application\CarryImages;
use App\Modules\Questions\Application\CheckLinks;
use App\Modules\Questions\Application\CloseQuizzes;
use App\Modules\Questions\Application\Contracts\ActivityRunner;
use App\Modules\Questions\Application\Contracts\BankCopies;
use App\Modules\Questions\Application\Contracts\BankParcels;
use App\Modules\Questions\Application\Contracts\ChallengeBank;
use App\Modules\Questions\Application\Contracts\GroupFigures;
use App\Modules\Questions\Application\Contracts\ImageParcels;
use App\Modules\Questions\Application\Contracts\LevelBank;
use App\Modules\Questions\Application\Contracts\LiveBank;
use App\Modules\Questions\Application\Contracts\LiveWriting;
use App\Modules\Questions\Application\Contracts\MockBank;
use App\Modules\Questions\Application\Contracts\PracticeBank;
use App\Modules\Questions\Application\Contracts\QuestionCatalog;
use App\Modules\Questions\Application\Contracts\QuestionStats;
use App\Modules\Questions\Application\Contracts\QuestionStyles;
use App\Modules\Questions\Application\Contracts\QuizResults;
use App\Modules\Questions\Application\Contracts\RemoteQuestions;
use App\Modules\Questions\Application\Contracts\Scenes;
use App\Modules\Questions\Application\Contracts\WrittenQuestions;
use App\Modules\Questions\Application\CopyBank;
use App\Modules\Questions\Application\Import\TendReadings;
use App\Modules\Questions\Application\LookOnlyScenes;
use App\Modules\Questions\Application\OwnStyles;
use App\Modules\Questions\Application\QuestionList;
use App\Modules\Questions\Application\ReadGroupFigures;
use App\Modules\Questions\Application\ReadQuestionStats;
use App\Modules\Questions\Application\ReadQuizResults;
use App\Modules\Questions\Application\ReceiveWritten;
use App\Modules\Questions\Application\RunActivity;
use App\Modules\Questions\Application\RunChallenge;
use App\Modules\Questions\Application\RunLevelTest;
use App\Modules\Questions\Application\RunLive;
use App\Modules\Questions\Application\RunMock;
use App\Modules\Questions\Application\RunPractice;
use App\Modules\Questions\Application\WriteLive;
use App\Modules\Questions\Console\ListMixedOptions;
use App\Modules\Questions\Http\AudioController;
use App\Modules\Questions\Http\BankController;
use App\Modules\Questions\Http\ExamController;
use App\Modules\Questions\Http\FormulaController;
use App\Modules\Questions\Http\FreeImageController;
use App\Modules\Questions\Http\ImageController;
use App\Modules\Questions\Http\ImportController;
use App\Modules\Questions\Http\LinkedMediaController;
use App\Modules\Questions\Http\QuestionController;
use App\Modules\Questions\Http\QuizController;
use App\Modules\Questions\Http\ReadingController;
use App\Modules\Questions\Http\ReviewController;
use App\Modules\Questions\Http\SampleController;
use App\Modules\Questions\Http\StyleController;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** Banco de preguntas y motor de actividades. El alumno no tiene rutas aquí: llega por su curso. */
final class QuestionsServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(BankCopies::class, CopyBank::class);
        $this->app->bind(QuestionCatalog::class, QuestionList::class);
        $this->app->bind(ActivityRunner::class, RunActivity::class);
        $this->app->bind(PracticeBank::class, RunPractice::class);
        $this->app->bind(LevelBank::class, RunLevelTest::class);
        $this->app->bind(LiveBank::class, RunLive::class);
        $this->app->bind(LiveWriting::class, WriteLive::class);
        $this->app->bind(ChallengeBank::class, RunChallenge::class);
        $this->app->bind(MockBank::class, RunMock::class);
        $this->app->bind(BankParcels::class, CarryBank::class);
        $this->app->bind(ImageParcels::class, CarryImages::class);
        $this->app->bind(GroupFigures::class, ReadGroupFigures::class);
        $this->app->bind(QuizResults::class, ReadQuizResults::class);
        $this->app->bind(QuestionStats::class, ReadQuestionStats::class);
        $this->app->bind(QuestionStyles::class, OwnStyles::class);
        $this->app->bind(Scenes::class, LookOnlyScenes::class);
        $this->app->bind(RemoteQuestions::class, AnsweredElsewhere::class);
        $this->app->bind(WrittenQuestions::class, ReceiveWritten::class);
    }

    public function boot(): void
    {
        if ($this->app->runningInConsole()) {
            $this->commands([ListMixedOptions::class]);
        }
        $this->callAfterResolving(Schedule::class, function (Schedule $schedule): void {
            $schedule->job(new CloseQuizzes)->everyFifteenSeconds();
            $schedule->job(new TendReadings)->everyTenMinutes();
            $schedule->job(new CheckLinks)->dailyAt('04:10');
        });

        // Hasta 50 archivos juntos, que se revisan y después se guardan; y mientras escribe, una por pausa
        RateLimiter::for('imports', fn (Request $request): Limit => Limit::perMinute(240)->by('imports|'.$request->session()->getId()));
        RateLimiter::for('free-images', fn (Request $request): Limit => Limit::perMinute(20)->by('free-images|'.$request->session()->getId()));
        // Un juego manda una petición por jugada
        RateLimiter::for('samples', fn (Request $request): Limit => Limit::perMinute(240)->by('samples|'.$request->ip()));
        Route::post('api/v1/landing/activities/{kind}', SampleController::class)->where('kind', '[a-z0-9_]{1,24}')->middleware('throttle:samples');

        Route::prefix('api/v1')->middleware(['institution', 'person:STUDENT'])->group(function (): void {
            Route::prefix('learn/courses/{course}/quizzes/{item}')->whereUuid(['course', 'item'])->group(function (): void {
                Route::get('/', [QuizController::class, 'show']);
                Route::post('attempts', [QuizController::class, 'start']);
                Route::get('attempts/{attempt}', [QuizController::class, 'attempt'])->whereUuid('attempt');
            });
            Route::prefix('quiz-attempts/{attempt}')->whereUuid('attempt')->group(function (): void {
                Route::put('questions/{question}', [QuizController::class, 'save'])->whereUuid('question');
                Route::post('questions/{question}/recording', [QuizController::class, 'record'])->whereUuid('question')->middleware('throttle:uploads');
                Route::post('questions/{question}/check', [QuizController::class, 'check'])->whereUuid('question');
                Route::post('questions/{question}/move', [QuizController::class, 'move'])->whereUuid('question');
                Route::post('advance', [QuizController::class, 'advance']);
                Route::post('events', [QuizController::class, 'note']);
                Route::post('finish', [QuizController::class, 'finish']);
            });
        });

        Route::prefix('api/v1/answer-reviews/{attempt}')->whereUuid('attempt')->middleware(['institution', 'person:TEACHER,COORDINATOR'])->group(function (): void {
            Route::get('/', [ReviewController::class, 'show']);
            Route::post('/', [ReviewController::class, 'grade'])->middleware('may:grades.change');
        });

        Route::prefix('api/v1')->middleware(['institution', 'person:STUDENT,TEACHER'])->get('recordings/{file}', [AudioController::class, 'recording'])->whereUuid('file');
        Route::prefix('api/v1')->middleware(['institution', 'person:STUDENT,TEACHER,COORDINATOR'])->post('formulas/line', FormulaController::class);
        Route::prefix('api/v1/question-styles')->middleware('institution')->group(function (): void {
            Route::get('/', [StyleController::class, 'index'])->middleware('person:STUDENT,TEACHER,COORDINATOR');
            Route::middleware(['person:COORDINATOR', 'may:institution.manage'])->group(function (): void {
                Route::post('/', [StyleController::class, 'store']);
                Route::put('{style}', [StyleController::class, 'update'])->whereUuid('style');
                Route::delete('{style}', [StyleController::class, 'destroy'])->whereUuid('style');
            });
        });

        Route::prefix('api/v1')->middleware(['institution', 'person:TEACHER,COORDINATOR'])->group(function (): void {
            Route::prefix('courses/{course}')->whereUuid('course')->group(function (): void {
                Route::get('linked-media', LinkedMediaController::class);
                Route::get('exam-topics', [ExamController::class, 'topics']);
                Route::post('question-options', [QuestionController::class, 'options'])->middleware('may:courses.edit');
                Route::prefix('exams/{item}')->whereUuid('item')->group(function (): void {
                    Route::get('/', [ExamController::class, 'show']);
                    Route::get('analysis', [ExamController::class, 'analysis']);
                    Route::put('exceptions', [ExamController::class, 'except'])->middleware('may:grades.change');
                    Route::put('code', [ExamController::class, 'code'])->middleware('may:courses.edit');
                    Route::get('attempts/{attempt}/events', [ExamController::class, 'events'])->whereUuid('attempt');
                    Route::post('attempts/{attempt}/close', [ExamController::class, 'close'])->whereUuid('attempt')->middleware('may:grades.change');
                });
            });
            Route::get('bank', [BankController::class, 'general']);
            Route::prefix('courses/{course}/bank')->whereUuid('course')->group(function (): void {
                Route::get('/', [BankController::class, 'course']);
                Route::post('questions', [BankController::class, 'bring'])->middleware('may:bank.edit');
                Route::delete('questions/{question}', [BankController::class, 'takeOut'])->whereUuid('question')->middleware('may:bank.edit');
            });
            Route::prefix('banks/{bank}')->whereUuid('bank')->group(function (): void {
                Route::post('topics', [BankController::class, 'addTopic'])->middleware('may:bank.edit');
                Route::get('questions', [QuestionController::class, 'index']);
                Route::post('questions', [QuestionController::class, 'store'])->middleware('may:bank.edit');
                Route::post('questions/several', [QuestionController::class, 'several'])->middleware('may:bank.edit');
                Route::delete('imports/{import}', [QuestionController::class, 'undo'])->whereUuid('import')->middleware('may:bank.edit');
                Route::post('import', [ImportController::class, 'store'])->middleware('throttle:imports')->middleware('may:bank.edit');
                Route::prefix('readings')->middleware('may:bank.edit')->group(function (): void {
                    Route::get('/', [ReadingController::class, 'index']);
                    Route::post('/', [ReadingController::class, 'store'])->middleware('throttle:imports');
                    Route::delete('/', [ReadingController::class, 'destroy']);
                    Route::get('{reading}', [ReadingController::class, 'show'])->whereUuid('reading');
                    Route::get('{reading}/file', [ReadingController::class, 'file'])->whereUuid('reading');
                });
                Route::get('export', [ImportController::class, 'export'])->middleware('plan:EXPORT');
            });
            Route::put('topics/{topic}', [BankController::class, 'updateTopic'])->whereUuid('topic')->middleware('may:bank.edit');
            Route::put('topics/{topic}/practice', [BankController::class, 'openTopic'])->whereUuid('topic')->middleware('may:bank.edit');
            Route::delete('topics/{topic}', [BankController::class, 'deleteTopic'])->whereUuid('topic')->middleware('may:bank.edit');

            Route::get('question-audio/{file}', [AudioController::class, 'question'])->whereUuid('file');
            Route::get('images', [ImageController::class, 'index']);
            Route::post('images', [ImageController::class, 'store'])->middleware('throttle:uploads')->middleware('may:bank.edit');
            Route::get('images/free', [FreeImageController::class, 'index'])->middleware('throttle:free-images');
            Route::get('images/free/open', [FreeImageController::class, 'open']);
            Route::get('images/free/{key}', [FreeImageController::class, 'show'])->where('key', '[0-9a-f-]{32,36}');
            Route::post('images/free/{key}', [FreeImageController::class, 'store'])->where('key', '[0-9a-f-]{32,36}')->middleware('throttle:uploads')->middleware('may:bank.edit');
            Route::post('images/{image}/withdrawal', [ImageController::class, 'withdraw'])->whereUuid('image')->middleware('may:bank.edit');
            Route::put('images/{image}', [ImageController::class, 'update'])->whereUuid('image')->middleware('may:bank.edit');
            Route::delete('images/{image}', [ImageController::class, 'destroy'])->whereUuid('image')->middleware('may:bank.edit');
            Route::get('questions/import/template', [ImportController::class, 'template']);
            Route::get('questions/kinds', [ImportController::class, 'kinds']);
            Route::get('questions/kinds/{kind}/rules', [ImportController::class, 'rules']);
            Route::post('questions/publish', [QuestionController::class, 'publishMany'])->middleware('may:bank.edit');
            Route::post('questions/preview', [QuestionController::class, 'preview']);
            Route::prefix('questions/{question}')->whereUuid('question')->group(function (): void {
                Route::get('/', [QuestionController::class, 'show']);
                Route::get('look', [QuestionController::class, 'look']);
                Route::put('/', [QuestionController::class, 'update'])->middleware('may:bank.edit');
                Route::delete('/', [QuestionController::class, 'destroy'])->middleware('may:bank.edit');
                Route::post('restore', [QuestionController::class, 'restore'])->middleware('may:bank.edit');
                Route::post('general', [QuestionController::class, 'makeGeneral'])->middleware('may:bank.edit');
            });
        });
    }
}
