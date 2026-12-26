<?php

declare(strict_types=1);

namespace App\Modules\Files;

use App\Modules\Files\Application\Contracts\AudioStore;
use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Files\Application\Contracts\ImageStore;
use App\Modules\Files\Application\Contracts\WorkStore;
use App\Modules\Files\Application\DeleteUnusedFiles;
use App\Modules\Files\Application\StoreAudio;
use App\Modules\Files\Application\StoreImage;
use App\Modules\Files\Application\StoreWork;
use App\Modules\Files\Http\FileController;
use App\Modules\Files\Infrastructure\ClamAv;
use App\Modules\Files\Infrastructure\FileQueries;
use App\Modules\Files\Infrastructure\VirusScanner;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

final class FilesServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(FileCatalog::class, FileQueries::class);
        $this->app->bind(AudioStore::class, StoreAudio::class);
        $this->app->bind(ImageStore::class, StoreImage::class);
        $this->app->bind(WorkStore::class, StoreWork::class);
        $this->callAfterResolving(Schedule::class, fn (Schedule $schedule) => $schedule->job(new DeleteUnusedFiles)->dailyAt('03:30'));
        $this->app->bind(VirusScanner::class, fn (): ClamAv => new ClamAv(config()->string('services.clamav.host'), config()->integer('services.clamav.port')));
    }

    public function boot(): void
    {
        Route::prefix('api/v1')->middleware('institution')->group(function (): void {
            Route::get('institution/logo', [FileController::class, 'logo']);
            Route::get('institution/entrance/photo', [FileController::class, 'entrancePhoto']);
            Route::get('web/photo', [FileController::class, 'webPhoto']);
            Route::get('institution/welcome/photo', [FileController::class, 'welcomePhoto'])->middleware('person');

            Route::middleware('person:TEACHER,COORDINATOR')->group(function (): void {
                Route::post('files', [FileController::class, 'store'])->middleware('throttle:uploads');
            });
            Route::get('files/{file}', [FileController::class, 'show'])->whereUuid('file')->middleware('person');

            Route::get('files/{file}/download', [FileController::class, 'download'])->whereUuid('file')
                ->middleware(['signed:relative', 'person'])->name('files.download');
        });
    }
}
