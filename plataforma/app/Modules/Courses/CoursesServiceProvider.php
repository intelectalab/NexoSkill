<?php

declare(strict_types=1);

namespace App\Modules\Courses;

use App\Modules\Assessment\Domain\Events\GradeChanged;
use App\Modules\Courses\Application\AdvanceWaitlists;
use App\Modules\Courses\Application\CarryCourse;
use App\Modules\Courses\Application\Categories;
use App\Modules\Courses\Application\ChangedCourses;
use App\Modules\Courses\Application\CompletePractice;
use App\Modules\Courses\Application\Completions;
use App\Modules\Courses\Application\Contracts\AuthoredCourses;
use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Courses\Application\Contracts\CourseCategories;
use App\Modules\Courses\Application\Contracts\CourseCompletion;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseItems;
use App\Modules\Courses\Application\Contracts\CourseModules;
use App\Modules\Courses\Application\Contracts\CourseParcels;
use App\Modules\Courses\Application\Contracts\CourseProgress;
use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Courses\Application\Contracts\DatedItems;
use App\Modules\Courses\Application\Contracts\FinishedModules;
use App\Modules\Courses\Application\Contracts\OpenCourses;
use App\Modules\Courses\Application\Contracts\Placement;
use App\Modules\Courses\Application\Contracts\PublicCourses;
use App\Modules\Courses\Application\Contracts\Waiting;
use App\Modules\Courses\Application\CourseLookup;
use App\Modules\Courses\Application\CourseSetup;
use App\Modules\Courses\Application\DraftModules;
use App\Modules\Courses\Application\Enrollments;
use App\Modules\Courses\Application\ItemDates;
use App\Modules\Courses\Application\LearnerCourse;
use App\Modules\Courses\Application\Levels;
use App\Modules\Courses\Application\PlaceStudents;
use App\Modules\Courses\Application\Progress;
use App\Modules\Courses\Application\PublishScheduled;
use App\Modules\Courses\Application\SelfEnrollment;
use App\Modules\Courses\Application\Standings;
use App\Modules\Courses\Application\TurnEnrollments;
use App\Modules\Courses\Application\Waitlist;
use App\Modules\Courses\Application\WriteCourse;
use App\Modules\Courses\Domain\Events\DraftChanged;
use App\Modules\Courses\Domain\Events\SeatFreed;
use App\Modules\Courses\Http\CategoryController;
use App\Modules\Courses\Http\ContentController;
use App\Modules\Courses\Http\CourseController;
use App\Modules\Courses\Http\GroupController;
use App\Modules\Courses\Http\KeepPublished;
use App\Modules\Courses\Http\LearnController;
use App\Modules\Courses\Http\ParticipantController;
use App\Modules\Courses\Http\PathController;
use App\Modules\Practice\Domain\Events\PracticeFinished;
use App\Modules\Questions\Domain\Events\AnswersGraded;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

final class CoursesServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(AuthoredCourses::class, WriteCourse::class);
        $this->app->bind(ChildClassrooms::class, Levels::class);
        $this->app->bind(CourseCompletion::class, Completions::class);
        $this->app->bind(CourseDirectory::class, CourseLookup::class);
        $this->app->bind(CourseItems::class, LearnerCourse::class);
        $this->app->bind(FinishedModules::class, LearnerCourse::class);
        $this->app->bind(CourseModules::class, DraftModules::class);
        $this->app->bind(CourseParcels::class, CarryCourse::class);
        $this->app->bind(CourseProgress::class, Progress::class);
        $this->app->bind(CourseSeats::class, Enrollments::class);
        $this->app->bind(CourseStanding::class, Standings::class);
        $this->app->bind(DatedItems::class, ItemDates::class);
        $this->app->bind(Waiting::class, Waitlist::class);
        $this->app->bind(CourseCategories::class, Categories::class);
        $this->app->bind(Placement::class, PlaceStudents::class);
        $this->app->bind(OpenCourses::class, SelfEnrollment::class);
        $this->app->bind(PublicCourses::class, CourseSetup::class);
    }

    public function boot(): void
    {
        $this->callAfterResolving(Schedule::class, fn (Schedule $schedule) => $schedule->job(new PublishScheduled)->everyFiveMinutes());
        $this->callAfterResolving(Schedule::class, fn (Schedule $schedule) => $schedule->job(new AdvanceWaitlists)->everyTenMinutes());
        $this->callAfterResolving(Schedule::class, fn (Schedule $schedule) => $schedule->job(new TurnEnrollments)->everyFiveMinutes());
        Event::listen(SeatFreed::class, [Waitlist::class, 'freed']);
        // Una clave corta se adivina probando: pocas por minuto
        RateLimiter::for('join-course', fn (Request $request): Limit => Limit::perMinute(10)->by('join-course|'.$request->session()->getId()));
        Event::listen(PracticeFinished::class, [CompletePractice::class, 'handle']);

        // Un curso visible muestra solo cada cambio, al terminar la petición que lo cambió
        $this->app->scoped(ChangedCourses::class);
        Event::listen(DraftChanged::class, fn (DraftChanged $e) => app(ChangedCourses::class)->add($e->courseId));
        Route::pushMiddlewareToGroup('institution', KeepPublished::class);
        Event::listen([GradeChanged::class, AnswersGraded::class], [Progress::class, 'whenGraded']);
        Route::prefix('api/v1')->middleware('institution')->group(function (): void {
            Route::middleware('person:STUDENT')->prefix('learn/courses')->group(function (): void {
                Route::get('/', [LearnController::class, 'index']);
                Route::post('join', [LearnController::class, 'join'])->middleware('throttle:join-course');
                Route::post('wait', [LearnController::class, 'wait'])->middleware('throttle:join-course');
                Route::post('{course}/enter', [LearnController::class, 'enter'])->whereUuid('course')->middleware('throttle:join-course');
                Route::post('{course}/wait', [LearnController::class, 'waitOpen'])->whereUuid('course')->middleware('throttle:join-course');
                Route::delete('{course}/wait', [LearnController::class, 'stopWaiting'])->whereUuid('course');
                Route::get('{course}', [LearnController::class, 'show'])->whereUuid('course');
                Route::get('{course}/classes', [LearnController::class, 'classes'])->whereUuid('course');
                Route::get('{course}/people', [LearnController::class, 'people'])->whereUuid('course');
                Route::get('{course}/items/{item}', [LearnController::class, 'item'])->whereUuid(['course', 'item']);
                Route::get('{course}/items/{item}/zip', [LearnController::class, 'zip'])->whereUuid(['course', 'item'])->middleware('throttle:30,1');
                Route::post('{course}/items/{item}/done', [LearnController::class, 'complete'])->whereUuid(['course', 'item']);
                Route::post('{course}/items/{item}/again', [LearnController::class, 'again'])->whereUuid(['course', 'item']);
                Route::post('{course}/items/{item}/questions/{question}', [LearnController::class, 'answer'])->whereUuid(['course', 'item', 'question']);
                Route::post('{course}/items/{item}/questions/{question}/moves', [LearnController::class, 'move'])->whereUuid(['course', 'item', 'question']);
                Route::post('{course}/items/{item}/questions/{question}/pieces', [LearnController::class, 'piece'])->whereUuid(['course', 'item', 'question']);
                Route::post('{course}/items/{item}/questions/{question}/recording', [LearnController::class, 'record'])->whereUuid(['course', 'item', 'question'])->middleware('throttle:uploads');
            });

            Route::get('learn/people', [LearnController::class, 'find'])->middleware('person:STUDENT');

            Route::middleware('person:STUDENT')->prefix('learn/paths')->group(function (): void {
                Route::get('/', [PathController::class, 'mine']);
                Route::delete('following', [PathController::class, 'unfollow']);
                Route::put('{path}/following', [PathController::class, 'follow'])->whereUuid('path');
            });

            Route::middleware(['person:COORDINATOR', 'may:courses.edit'])->prefix('paths')->group(function (): void {
                Route::get('/', [PathController::class, 'index']);
                Route::post('/', [PathController::class, 'save']);
                Route::put('{path}', [PathController::class, 'save'])->whereUuid('path');
                Route::delete('{path}', [PathController::class, 'destroy'])->whereUuid('path');
            });

            Route::middleware('person:TEACHER,COORDINATOR')->group(function (): void {
                Route::get('courses', [CourseController::class, 'index']);
                Route::get('courses/export', [CourseController::class, 'sheet'])->middleware('throttle:20,1');
                Route::post('courses', [CourseController::class, 'store'])->middleware('may:courses.create');
                Route::get('course-people', [CourseController::class, 'people']);
                Route::get('course-code', [CourseController::class, 'code']);
                Route::get('course-looks', [CourseController::class, 'looks']);
                Route::get('groups', [GroupController::class, 'index']);

                Route::prefix('courses/{course}')->whereUuid('course')->group(function (): void {
                    Route::get('/', [CourseController::class, 'show']);
                    Route::put('/', [CourseController::class, 'update'])->middleware('may:courses.edit');
                    Route::post('copy', [CourseController::class, 'copy'])->middleware('may:courses.create');
                    Route::put('archived', [CourseController::class, 'archive'])->middleware('may:courses.edit');
                    Route::delete('/', [CourseController::class, 'destroy'])->middleware('may:courses.edit');
                    Route::put('schedule', [CourseController::class, 'schedule'])->middleware('may:courses.publish');
                    Route::put('cover', [CourseController::class, 'cover'])->middleware('may:courses.edit');
                    Route::put('visible', [CourseController::class, 'visible'])->middleware('may:courses.publish');
                    Route::post('publish', [CourseController::class, 'publish'])->middleware('may:courses.publish');
                    Route::put('teachers', [CourseController::class, 'teachers'])->middleware('may:courses.edit');
                    Route::get('files/{file}', [CourseController::class, 'fileLink'])->whereUuid('file');
                    Route::post('sections', [ContentController::class, 'addSection'])->middleware('may:courses.edit');
                    Route::post('items', [ContentController::class, 'addItem'])->middleware('may:courses.edit');
                    Route::post('form-files/book', [ContentController::class, 'readWord'])->middleware('may:courses.edit');
                    Route::post('link-preview', [ContentController::class, 'previewLink'])->middleware(['may:courses.edit', 'throttle:30,1']);
                    Route::post('share', [ContentController::class, 'share'])->middleware('may:courses.edit');
                    Route::post('bring', [ContentController::class, 'bring'])->middleware('may:courses.edit');
                    Route::get('practice-topics', [ContentController::class, 'practiceTopics'])->middleware('may:courses.edit');
                    Route::get('participants', [ParticipantController::class, 'index']);
                    Route::post('participants', [ParticipantController::class, 'store'])->middleware('may:courses.enroll');
                    Route::put('participants/{student}', [ParticipantController::class, 'dates'])->whereUuid('student')->middleware('may:courses.enroll');
                    Route::put('staff/{person}', [ParticipantController::class, 'staff'])->whereUuid('person')->middleware('may:courses.edit');
                    Route::delete('staff/{person}', [ParticipantController::class, 'dropStaff'])->whereUuid('person')->middleware('may:courses.edit');
                    Route::delete('participants/{student}', [ParticipantController::class, 'destroy'])->whereUuid('student')->middleware('may:courses.enroll');
                    Route::delete('waitlist/{student}', [ParticipantController::class, 'dropWaiting'])->whereUuid('student')->middleware('may:courses.enroll');
                    Route::post('groups', [ParticipantController::class, 'linkGroup'])->middleware('may:courses.enroll');
                    Route::delete('groups/{group}', [ParticipantController::class, 'unlinkGroup'])->whereUuid('group')->middleware('may:courses.enroll');
                });

                Route::prefix('sections/{section}')->whereUuid('section')->group(function (): void {
                    Route::put('/', [ContentController::class, 'updateSection'])->middleware('may:courses.edit');
                    Route::delete('/', [ContentController::class, 'deleteSection'])->middleware('may:courses.edit');
                    Route::put('conditions', [ContentController::class, 'setConditions'])->middleware('may:courses.edit');
                    Route::put('payment', [ContentController::class, 'setPayment'])->middleware('may:courses.edit');
                    Route::put('visibility', [ContentController::class, 'hideSection'])->middleware('may:courses.edit');
                    Route::post('move', [ContentController::class, 'moveSection'])->middleware('may:courses.edit');
                    Route::post('copy', [ContentController::class, 'copySection'])->middleware('may:courses.edit');
                });

                Route::prefix('items/{item}')->whereUuid('item')->group(function (): void {
                    Route::put('/', [ContentController::class, 'updateItem'])->middleware('may:courses.edit');
                    Route::delete('/', [ContentController::class, 'deleteItem'])->middleware('may:courses.edit');
                    Route::post('move', [ContentController::class, 'moveItem'])->middleware('may:courses.edit');
                    Route::post('copy', [ContentController::class, 'copyItem'])->middleware('may:courses.edit');
                });
            });

            Route::middleware(['person:COORDINATOR', 'may:institution.manage'])->group(function (): void {
                Route::get('enroll-ways', [CourseController::class, 'ways']);
                Route::put('enroll-ways', [CourseController::class, 'allowWays']);
            });

            // Quien arma un curso elige su categoría o agrega la que falta; ordenarlas y unirlas es de la institución
            Route::middleware('person:TEACHER,COORDINATOR')->group(function (): void {
                Route::get('course-categories', [CategoryController::class, 'index']);
                Route::post('course-categories', [CategoryController::class, 'save'])->middleware('may:courses.edit');
            });
            Route::middleware(['person:COORDINATOR', 'may:courses.edit'])->prefix('course-categories')->group(function (): void {
                Route::get('{category}/uses', [CategoryController::class, 'uses'])->whereUuid('category');
                Route::post('{category}/merge', [CategoryController::class, 'merge'])->whereUuid('category');
                Route::put('order', [CategoryController::class, 'order']);
                Route::put('{category}', [CategoryController::class, 'save'])->whereUuid('category');
                Route::delete('{category}', [CategoryController::class, 'destroy'])->whereUuid('category');
            });

            Route::middleware('person:COORDINATOR')->prefix('groups')->group(function (): void {
                Route::post('/', [GroupController::class, 'store'])->middleware('may:groups.manage');
                Route::prefix('{group}')->whereUuid('group')->group(function (): void {
                    Route::put('/', [GroupController::class, 'update'])->middleware('may:groups.manage');
                    Route::delete('/', [GroupController::class, 'destroy'])->middleware('may:groups.manage');
                    Route::get('members', [GroupController::class, 'members']);
                    Route::post('members', [GroupController::class, 'addMembers'])->middleware('may:groups.manage');
                    Route::delete('members/{student}', [GroupController::class, 'removeMember'])->whereUuid('student')->middleware('may:groups.manage');
                });
            });
        });
    }
}
