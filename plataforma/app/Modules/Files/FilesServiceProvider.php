<?php

declare(strict_types=1);

namespace App\Modules\Files;

use App\Modules\Files\Application\CarryFiles;
use App\Modules\Files\Application\Contracts\AudioStore;
use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Files\Application\Contracts\FileParcels;
use App\Modules\Files\Application\Contracts\ImageStore;
use App\Modules\Files\Application\Contracts\PackageFiles;
use App\Modules\Files\Application\Contracts\TextFiles;
use App\Modules\Files\Application\Contracts\UploadLimits;
use App\Modules\Files\Application\Contracts\WorkStore;
use App\Modules\Files\Application\DeleteUnusedFiles;
use App\Modules\Files\Application\KeepLimits;
use App\Modules\Files\Application\StoreAudio;
use App\Modules\Files\Application\StoreImage;
use App\Modules\Files\Application\StorePackage;
use App\Modules\Files\Application\StoreWork;
use App\Modules\Files\Application\TextFileStore;
use App\Modules\Files\Http\FileController;
use App\Modules\Files\Http\LimitsController;
use App\Modules\Files\Http\TextFileController;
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
        $this->app->bind(FileParcels::class, CarryFiles::class);
        $this->app->bind(AudioStore::class, StoreAudio::class);
        $this->app->bind(ImageStore::class, StoreImage::class);
        $this->app->bind(WorkStore::class, StoreWork::class);
        $this->app->bind(PackageFiles::class, StorePackage::class);
        $this->app->bind(TextFiles::class, TextFileStore::class);
        $this->app->bind(UploadLimits::class, KeepLimits::class);
        $this->callAfterResolving(Schedule::class, fn (Schedule $schedule) => $schedule->job(new DeleteUnusedFiles)->dailyAt('03:30'));
        $this->app->bind(VirusScanner::class, fn (): ClamAv => new ClamAv(config()->string('services.clamav.host'), config()->integer('services.clamav.port')));
    }

    public function boot(): void
    {
        Route::prefix('api/v1')->middleware('institution')->group(function (): void {
            Route::get('institution/logo', [FileController::class, 'logo']);
            Route::get('institution/logo.png', [FileController::class, 'mailLogo'])->middleware('throttle:300,1');
            Route::get('mail-images/{file}.png', [FileController::class, 'mailImage'])->whereUuid('file')->middleware('throttle:300,1');
            Route::get('institution/entrance/photo', [FileController::class, 'entrancePhoto']);
            Route::get('institution/welcome/photo', [FileController::class, 'welcomePhoto'])->middleware('person');

            Route::middleware(['person:COORDINATOR', 'may:institution.manage'])->group(function (): void {
                Route::get('institution/file-limits', [LimitsController::class, 'show']);
                Route::put('institution/file-limits', [LimitsController::class, 'update']);
            });
            Route::middleware('person:TEACHER,COORDINATOR')->group(function (): void {
                Route::post('files', [FileController::class, 'store'])->middleware('throttle:uploads');
                Route::post('text-files/copy/{picture}', [TextFileController::class, 'copy'])->whereUuid('picture')->middleware('throttle:uploads');
            });
            Route::post('text-files', [TextFileController::class, 'store'])->middleware(['person', 'throttle:uploads']);
            Route::post('text-files/bring', [TextFileController::class, 'bring'])->middleware(['person', 'throttle:uploads']);
            Route::get('text-files/{file}', [TextFileController::class, 'show'])->whereUuid('file')->middleware('person');
            Route::get('files/{file}', [FileController::class, 'show'])->whereUuid('file')->middleware('person');

            Route::get('files/{file}/text', [FileController::class, 'text'])->whereUuid('file')->middleware(['signed:relative', 'person', 'throttle:60,1'])->name('files.text');
            Route::get('files/{file}/download', [FileController::class, 'download'])->whereUuid('file')
                ->middleware(['signed:relative', 'person'])->name('files.download');
        });
    }
}
