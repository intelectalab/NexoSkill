<?php

declare(strict_types=1);

namespace App\Modules\Platform;

use App\Modules\Platform\Application\CheckServices;
use App\Modules\Platform\Console\SavePlatformAdmin;
use App\Modules\Platform\Http\EnsurePlatformAdmin;
use App\Modules\Platform\Http\InstitutionController;
use App\Modules\Platform\Http\PlatformSession;
use App\Modules\Platform\Http\SessionController;
use App\Modules\Platform\Http\StatusController;
use App\Modules\Platform\Infrastructure\DatabaseProbe;
use App\Modules\Platform\Infrastructure\HttpProbe;
use App\Modules\Platform\Infrastructure\QueueHeartbeat;
use App\Modules\Platform\Infrastructure\QueueProbe;
use App\Modules\Platform\Infrastructure\RedisProbe;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

final class PlatformServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(CheckServices::class, fn (): CheckServices => new CheckServices([
            new DatabaseProbe,
            new RedisProbe,
            new QueueProbe,
            new HttpProbe('math', config()->string('services.math.url').'/health'),
            new HttpProbe('realtime', config()->string('services.realtime.url').'/up'),
        ]));

        $this->callAfterResolving(Schedule::class, function (Schedule $schedule): void {
            $schedule->job(new QueueHeartbeat)->everyTenSeconds();
        });
    }

    public function boot(): void
    {
        if ($this->app->runningInConsole()) {
            $this->commands([SavePlatformAdmin::class]);
        }

        // Tiene que correr antes que la sesión de Laravel, que se crea con la configuración que encuentre.
        $this->app->make(Kernel::class)->prependToMiddlewarePriority(PlatformSession::class);

        Route::middleware('throttle:60,1')->prefix('api/v1')->group(function (): void {
            Route::get('status', StatusController::class);
        });

        Route::domain(config()->string('tenancy.admin_host'))->prefix('api/v1/platform')
            ->middleware(['throttle:120,1', PlatformSession::class, 'web'])
            ->group(function (): void {
                Route::get('session', [SessionController::class, 'show']);
                Route::post('session', [SessionController::class, 'store']);
                Route::post('session/code', [SessionController::class, 'confirm']);
                Route::delete('session', [SessionController::class, 'destroy']);

                Route::middleware(EnsurePlatformAdmin::class)->group(function (): void {
                    Route::get('institutions', [InstitutionController::class, 'index']);
                    Route::post('institutions', [InstitutionController::class, 'store']);
                    Route::put('institutions/{institution}', [InstitutionController::class, 'update'])->whereUuid('institution');
                    Route::post('institutions/{institution}/suspend', [InstitutionController::class, 'suspend'])->whereUuid('institution');
                    Route::post('institutions/{institution}/reactivate', [InstitutionController::class, 'reactivate'])->whereUuid('institution');
                    Route::post('institutions/{institution}/administrators', [InstitutionController::class, 'inviteAdministrator'])->whereUuid('institution');
                });
            });
    }
}
