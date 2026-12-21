<?php

declare(strict_types=1);

namespace App\Modules\Platform;

use App\Modules\Platform\Application\CheckServices;
use App\Modules\Platform\Http\StatusController;
use App\Modules\Platform\Infrastructure\DatabaseProbe;
use App\Modules\Platform\Infrastructure\HttpProbe;
use App\Modules\Platform\Infrastructure\QueueHeartbeat;
use App\Modules\Platform\Infrastructure\QueueProbe;
use App\Modules\Platform\Infrastructure\RedisProbe;
use Illuminate\Console\Scheduling\Schedule;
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
        Route::middleware('throttle:60,1')->prefix('api/v1')->group(function (): void {
            Route::get('status', StatusController::class);
        });
    }
}
