<?php

declare(strict_types=1);

namespace App\Modules\Files;

use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Files\Application\Contracts\ImageStore;
use App\Modules\Files\Application\StoreImage;
use App\Modules\Files\Http\FileController;
use App\Modules\Files\Infrastructure\ClamAv;
use App\Modules\Files\Infrastructure\FileQueries;
use App\Modules\Files\Infrastructure\VirusScanner;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

final class FilesServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(FileCatalog::class, FileQueries::class);
        $this->app->bind(ImageStore::class, StoreImage::class);
        $this->app->bind(VirusScanner::class, fn (): ClamAv => new ClamAv(config()->string('services.clamav.host'), config()->integer('services.clamav.port')));
    }

    public function boot(): void
    {
        Route::prefix('api/v1')->middleware('institution')->group(function (): void {
            Route::get('institution/logo', [FileController::class, 'logo']);

            Route::middleware('person:TEACHER,COORDINATOR')->group(function (): void {
                Route::post('files', [FileController::class, 'store'])->middleware('throttle:60,1');
                Route::get('files/{file}', [FileController::class, 'show'])->whereUuid('file');
            });

            Route::get('files/{file}/download', [FileController::class, 'download'])->whereUuid('file')
                ->middleware(['signed:relative', 'person'])->name('files.download');
        });
    }
}
