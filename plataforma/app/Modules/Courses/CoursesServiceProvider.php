<?php

declare(strict_types=1);

namespace App\Modules\Courses;

use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseItems;
use App\Modules\Courses\Application\Contracts\CourseProgress;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Courses\Application\CourseLookup;
use App\Modules\Courses\Application\LearnerCourse;
use App\Modules\Courses\Application\Levels;
use App\Modules\Courses\Application\Progress;
use App\Modules\Courses\Application\Standings;
use App\Modules\Courses\Http\ContentController;
use App\Modules\Courses\Http\CourseController;
use App\Modules\Courses\Http\GroupController;
use App\Modules\Courses\Http\LearnController;
use App\Modules\Courses\Http\ParticipantController;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

final class CoursesServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(ChildClassrooms::class, Levels::class);
        $this->app->bind(CourseDirectory::class, CourseLookup::class);
        $this->app->bind(CourseItems::class, LearnerCourse::class);
        $this->app->bind(CourseProgress::class, Progress::class);
        $this->app->bind(CourseStanding::class, Standings::class);
    }

    public function boot(): void
    {
        Route::prefix('api/v1')->middleware('institution')->group(function (): void {
            Route::middleware('person:STUDENT')->prefix('learn/courses')->group(function (): void {
                Route::get('/', [LearnController::class, 'index']);
                Route::get('{course}', [LearnController::class, 'show'])->whereUuid('course');
                Route::get('{course}/items/{item}', [LearnController::class, 'item'])->whereUuid(['course', 'item']);
                Route::post('{course}/items/{item}/done', [LearnController::class, 'complete'])->whereUuid(['course', 'item']);
                Route::post('{course}/items/{item}/again', [LearnController::class, 'again'])->whereUuid(['course', 'item']);
                Route::post('{course}/items/{item}/questions/{question}', [LearnController::class, 'answer'])->whereUuid(['course', 'item', 'question']);
                Route::post('{course}/items/{item}/questions/{question}/moves', [LearnController::class, 'move'])->whereUuid(['course', 'item', 'question']);
                Route::post('{course}/items/{item}/questions/{question}/recording', [LearnController::class, 'record'])->whereUuid(['course', 'item', 'question'])->middleware('throttle:uploads');
            });

            Route::middleware('person:TEACHER,COORDINATOR')->group(function (): void {
                Route::get('courses', [CourseController::class, 'index']);
                Route::post('courses', [CourseController::class, 'store']);
                Route::get('course-people', [CourseController::class, 'people']);
                Route::get('groups', [GroupController::class, 'index']);

                Route::prefix('courses/{course}')->whereUuid('course')->group(function (): void {
                    Route::get('/', [CourseController::class, 'show']);
                    Route::put('/', [CourseController::class, 'update']);
                    Route::put('cover', [CourseController::class, 'cover']);
                    Route::post('publish', [CourseController::class, 'publish']);
                    Route::put('teachers', [CourseController::class, 'teachers']);
                    Route::get('files/{file}', [CourseController::class, 'fileLink'])->whereUuid('file');
                    Route::post('sections', [ContentController::class, 'addSection']);
                    Route::post('items', [ContentController::class, 'addItem']);
                    Route::get('participants', [ParticipantController::class, 'index']);
                    Route::post('participants', [ParticipantController::class, 'store']);
                    Route::delete('participants/{student}', [ParticipantController::class, 'destroy'])->whereUuid('student');
                    Route::post('groups', [ParticipantController::class, 'linkGroup']);
                    Route::delete('groups/{group}', [ParticipantController::class, 'unlinkGroup'])->whereUuid('group');
                });

                Route::prefix('sections/{section}')->whereUuid('section')->group(function (): void {
                    Route::put('/', [ContentController::class, 'updateSection']);
                    Route::delete('/', [ContentController::class, 'deleteSection']);
                    Route::post('move', [ContentController::class, 'moveSection']);
                });

                Route::prefix('items/{item}')->whereUuid('item')->group(function (): void {
                    Route::put('/', [ContentController::class, 'updateItem']);
                    Route::delete('/', [ContentController::class, 'deleteItem']);
                    Route::post('move', [ContentController::class, 'moveItem']);
                });
            });

            Route::middleware('person:COORDINATOR')->prefix('groups')->group(function (): void {
                Route::post('/', [GroupController::class, 'store']);
                Route::prefix('{group}')->whereUuid('group')->group(function (): void {
                    Route::put('/', [GroupController::class, 'update']);
                    Route::delete('/', [GroupController::class, 'destroy']);
                    Route::get('members', [GroupController::class, 'members']);
                    Route::post('members', [GroupController::class, 'addMembers']);
                    Route::delete('members/{student}', [GroupController::class, 'removeMember'])->whereUuid('student');
                });
            });
        });
    }
}
