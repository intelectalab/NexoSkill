<?php

declare(strict_types=1);

namespace App\Modules\Assessment;

use App\Modules\Assessment\Application\Contracts\CourseResults;
use App\Modules\Assessment\Application\Contracts\Deadlines;
use App\Modules\Assessment\Application\Contracts\GradedItems;
use App\Modules\Assessment\Application\Contracts\PersonalDates;
use App\Modules\Assessment\Application\Contracts\StudentGrades;
use App\Modules\Assessment\Application\Extensions;
use App\Modules\Assessment\Application\FinalGrades;
use App\Modules\Assessment\Application\ItemSettings;
use App\Modules\Assessment\Application\LearnerGrades;
use App\Modules\Assessment\Application\ReadDeadlines;
use App\Modules\Assessment\Http\ForumGradeController;
use App\Modules\Assessment\Http\GradingController;
use App\Modules\Assessment\Http\HomePhotoController;
use App\Modules\Assessment\Http\LearnerController;
use App\Modules\Assessment\Http\MissingController;
use App\Modules\Assessment\Http\ScaleController;
use App\Modules\Assessment\Http\TaskController;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** Tareas, notas y escalas. El cuestionario se rinde en Questions, que tiene las preguntas; aquí se configura y se pesa. */
final class AssessmentServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(GradedItems::class, ItemSettings::class);
        $this->app->bind(CourseResults::class, FinalGrades::class);
        $this->app->bind(StudentGrades::class, LearnerGrades::class);
        $this->app->bind(PersonalDates::class, Extensions::class);
        $this->app->bind(Deadlines::class, ReadDeadlines::class);
    }

    public function boot(): void
    {
        Route::prefix('api/v1')->middleware('institution')->group(function (): void {
            Route::middleware('person:STUDENT')->prefix('learn')->group(function (): void {
                Route::get('grades', [LearnerController::class, 'grades']);
                Route::get('courses/{course}/grades', [LearnerController::class, 'courseGrades'])->whereUuid('course');
                Route::get('courses/{course}/forum-grades/{item}', [ForumGradeController::class, 'mine'])->whereUuid(['course', 'item']);
                Route::prefix('courses/{course}/tasks/{item}')->whereUuid(['course', 'item'])->group(function (): void {
                    Route::get('/', [LearnerController::class, 'task']);
                    Route::put('/', [LearnerController::class, 'save']);
                    Route::post('home', [LearnerController::class, 'doneAtHome']);
                    Route::post('files', [LearnerController::class, 'upload'])->middleware('throttle:uploads');
                });
            });

            Route::middleware('person:PARENT')->prefix('family/{student}/home-work')->whereUuid(['student', 'course', 'item'])->group(function (): void {
                Route::get('/', [HomePhotoController::class, 'index']);
                Route::post('{course}/{item}', [HomePhotoController::class, 'store'])->middleware('throttle:uploads');
            });

            Route::middleware('person:TEACHER')->get('to-grade', [GradingController::class, 'queue']);

            Route::middleware('person:TEACHER,COORDINATOR')->group(function (): void {
                Route::get('task-comments', [GradingController::class, 'comments']);
                Route::prefix('courses/{course}/tasks/{item}')->whereUuid(['course', 'item'])->group(function (): void {
                    Route::get('/', [TaskController::class, 'show']);
                    Route::put('extensions', [TaskController::class, 'extend'])->middleware('may:grades.change');
                    Route::put('teams', [TaskController::class, 'group'])->middleware('may:grades.change');
                });
                Route::prefix('courses/{course}/forum-grades/{item}')->whereUuid(['course', 'item', 'student'])->group(function (): void {
                    Route::get('/', [ForumGradeController::class, 'index']);
                    Route::get('{student}', [ForumGradeController::class, 'show']);
                    Route::put('{student}', [ForumGradeController::class, 'update'])->middleware('may:grades.change');
                });
                Route::prefix('task-works/{work}')->whereUuid('work')->group(function (): void {
                    Route::get('/', [GradingController::class, 'work']);
                    Route::post('grade', [GradingController::class, 'gradeWork'])->middleware('may:grades.change');
                    Route::post('return', [GradingController::class, 'returnWork'])->middleware('may:grades.change');
                });
                Route::prefix('courses/{course}')->whereUuid('course')->group(function (): void {
                    Route::get('grades', [GradingController::class, 'book']);
                    Route::put('grades/{student}/{item}', [GradingController::class, 'change'])->whereUuid(['student', 'item'])->middleware('may:grades.change');
                    Route::get('grades/{student}/{item}/history', [GradingController::class, 'history'])->whereUuid(['student', 'item']);
                    Route::get('weights', [GradingController::class, 'weights']);
                    Route::put('weights', [GradingController::class, 'saveWeights'])->middleware('may:grades.change');
                    Route::post('weights/preview', [GradingController::class, 'previewWeights'])->middleware('may:grades.change');
                });
                Route::post('courses/{course}/items/{item}/missing', MissingController::class)->whereUuid(['course', 'item'])->middleware(['may:announcements.send', 'throttle:announcements']);
                Route::get('grade-scales', [ScaleController::class, 'index']);
            });

            Route::middleware('person:COORDINATOR')->group(function (): void {
                Route::post('grade-scales', [ScaleController::class, 'store'])->middleware('may:institution.manage');
                Route::post('grade-scales/{scale}/default', [ScaleController::class, 'makeDefault'])->whereUuid('scale')->middleware('may:institution.manage');
                Route::delete('grade-scales/{scale}', [ScaleController::class, 'archive'])->whereUuid('scale')->middleware('may:institution.manage');
                Route::put('institution/substitute', [ScaleController::class, 'substitute'])->middleware('may:institution.manage');
            });
        });
    }
}
