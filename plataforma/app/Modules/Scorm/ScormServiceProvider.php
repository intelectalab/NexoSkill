<?php

declare(strict_types=1);

namespace App\Modules\Scorm;

use App\Modules\Scorm\Application\Contracts\ScormItems;
use App\Modules\Scorm\Application\Contracts\ScormResults;
use App\Modules\Scorm\Application\DeleteUnusedPackages;
use App\Modules\Scorm\Application\ItemPackages;
use App\Modules\Scorm\Application\ReadResults;
use App\Modules\Scorm\Http\ContentController;
use App\Modules\Scorm\Http\PackageController;
use App\Modules\Scorm\Http\PlayerController;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

final class ScormServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(ScormItems::class, ItemPackages::class);
        $this->app->bind(ScormResults::class, ReadResults::class);
    }

    public function boot(): void
    {
        $this->callAfterResolving(Schedule::class, fn (Schedule $schedule) => $schedule->job(new DeleteUnusedPackages, 'long', config()->string('queue.long'))->dailyAt('03:50'));

        Route::prefix('api/v1')->middleware('institution')->group(function (): void {
            Route::middleware('person:STUDENT')->prefix('learn/courses/{course}/items/{item}/scorm')->whereUuid(['course', 'item', 'attempt'])->group(function (): void {
                Route::get('/', [PlayerController::class, 'show']);
                Route::post('open', [PlayerController::class, 'open']);
                Route::put('{attempt}', [PlayerController::class, 'commit']);
            });
            Route::middleware('person:TEACHER,COORDINATOR')->prefix('courses/{course}')->whereUuid(['course', 'item', 'package'])->group(function (): void {
                Route::post('scorm/parts', [PackageController::class, 'receive'])->middleware(['may:courses.edit', 'plan:SCORM', 'throttle:uploads']);
                Route::post('scorm', [PackageController::class, 'store'])->middleware(['may:courses.edit', 'plan:SCORM', 'throttle:uploads']);
                Route::get('scorm/{package}', [PackageController::class, 'show']);
                Route::post('scorm/{package}/open', [PackageController::class, 'preview']);
                Route::get('items/{item}/scorm/results', [PackageController::class, 'results']);
            });
        });

        $host = parse_url(config()->string('tenancy.content_url'), PHP_URL_HOST);
        if (is_string($host)) {
            Route::domain($host)->prefix('contenido')->group(function (): void {
                Route::get('puente.js', [ContentController::class, 'script']);
                Route::get('{token}/', [ContentController::class, 'bridge'])->where('token', '[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+');
                Route::get('{token}/p/{path}', [ContentController::class, 'file'])->where(['token' => '[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+', 'path' => '.*']);
            });
        }
    }
}
