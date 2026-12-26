<?php

declare(strict_types=1);

namespace App\Modules\MockExams;

use App\Modules\Courses\Domain\Events\CourseCopied;
use App\Modules\MockExams\Application\Contracts\CourseMocks;
use App\Modules\MockExams\Application\Contracts\MockDates;
use App\Modules\MockExams\Application\CopyMocks;
use App\Modules\MockExams\Application\MockShelf;
use App\Modules\MockExams\Http\ManageController;
use App\Modules\MockExams\Http\MockController;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** Exámenes de práctica por áreas, con el tiempo y el puntaje de uno real. Las preguntas las entrega y corrige Questions. */
final class MockExamsServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(MockDates::class, MockShelf::class);
        $this->app->bind(CourseMocks::class, MockShelf::class);
    }

    public function boot(): void
    {
        Event::listen(CourseCopied::class, [CopyMocks::class, 'handle']);

        Route::prefix('api/v1')->middleware(['institution', 'person:STUDENT'])->group(function (): void {
            Route::get('mocks', [MockController::class, 'index']);
            Route::post('mocks/{mock}/attempts', [MockController::class, 'start'])->whereUuid('mock');
            Route::get('mock-attempts/{attempt}', [MockController::class, 'attempt'])->whereUuid('attempt');
        });

        Route::prefix('api/v1/mocks')->middleware(['institution', 'person:TEACHER,COORDINATOR'])->group(function (): void {
            Route::get('manage', [ManageController::class, 'show']);
            Route::post('/', [ManageController::class, 'store'])->middleware(['may:exams.manage', 'plan:MOCKS']);
            Route::prefix('{mock}')->whereUuid('mock')->group(function (): void {
                Route::put('/', [ManageController::class, 'update'])->middleware('may:exams.manage');
                Route::delete('/', [ManageController::class, 'destroy'])->middleware('may:exams.manage');
                Route::post('publish', [ManageController::class, 'publish'])->middleware(['may:exams.manage', 'plan:MOCKS']);
                Route::post('duplicate', [ManageController::class, 'duplicate'])->middleware(['may:exams.manage', 'plan:MOCKS']);
                Route::get('sample', [ManageController::class, 'sample']);
                Route::get('results', [ManageController::class, 'results']);
            });
        });
    }
}
