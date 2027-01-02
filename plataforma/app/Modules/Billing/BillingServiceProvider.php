<?php

declare(strict_types=1);

namespace App\Modules\Billing;

use App\Modules\Billing\Application\Contracts\ActiveStudents;
use App\Modules\Billing\Application\Contracts\Plan;
use App\Modules\Billing\Application\Contracts\PlanCatalog;
use App\Modules\Billing\Application\CurrentPlan;
use App\Modules\Billing\Application\KnownKeys;
use App\Modules\Billing\Application\StudentMonths;
use App\Modules\Billing\Application\WatchPlans;
use App\Modules\Billing\Domain\PlanLimit;
use App\Modules\Billing\Http\KeepReadOnly;
use App\Modules\Billing\Http\PlanController;
use App\Modules\Billing\Http\RequireFeature;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Contracts\Debug\ExceptionHandler;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Exceptions\Handler;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** El plan de cada institución: qué incluye, cuánto usa y qué pasa cuando vence. */
final class BillingServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(Plan::class, CurrentPlan::class);
        $this->app->bind(PlanCatalog::class, KnownKeys::class);
        $this->app->bind(ActiveStudents::class, StudentMonths::class);
        $this->callAfterResolving(Schedule::class, fn (Schedule $schedule) => $schedule->job(new WatchPlans)->hourly());
        // La base es la que cuenta: su aviso se vuelve un mensaje que se entiende
        $this->callAfterResolving(ExceptionHandler::class, function (ExceptionHandler $handler): void {
            if ($handler instanceof Handler) {
                $handler->map(QueryException::class, fn (QueryException $e) => PlanLimit::from($e) ?? $e);
            }
        });
    }

    public function boot(): void
    {
        Route::aliasMiddleware('plan', RequireFeature::class);
        Route::pushMiddlewareToGroup('institution', KeepReadOnly::class);

        Route::prefix('api/v1/institution/plan')->middleware(['institution', 'person:COORDINATOR', 'may:institution.manage'])->group(function (): void {
            Route::get('/', [PlanController::class, 'show']);
            Route::get('students/{month}', [PlanController::class, 'students']);
            Route::post('request', [PlanController::class, 'request'])->middleware('throttle:10,60');
        });
        // En la cuenta personal de un docente no hay administración: su plan lo ve su dueño
        Route::prefix('api/v1/teacher/plan')->middleware(['institution', 'person:TEACHER', 'personal'])->group(function (): void {
            Route::get('/', [PlanController::class, 'show']);
            Route::get('students/{month}', [PlanController::class, 'students']);
            Route::post('request', [PlanController::class, 'request'])->middleware('throttle:10,60');
        });
    }
}
