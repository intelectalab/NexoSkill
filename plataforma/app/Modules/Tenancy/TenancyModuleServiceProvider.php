<?php

declare(strict_types=1);

namespace App\Modules\Tenancy;

use App\Modules\Tenancy\Http\AppearanceController;
use App\Modules\Tenancy\Http\InstitutionController;
use App\Shared\Tenancy\ResolveInstitution;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

final class TenancyModuleServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        Route::middleware(['throttle:120,1', ResolveInstitution::class])->prefix('api/v1')->group(function (): void {
            Route::get('institution', InstitutionController::class);
        });

        Route::middleware(['institution', 'person:COORDINATOR'])->prefix('api/v1')->group(function (): void {
            Route::put('institution/appearance', AppearanceController::class);
            Route::post('institution/logo', [AppearanceController::class, 'logo'])->middleware('throttle:uploads');
            Route::delete('institution/logo', [AppearanceController::class, 'removeLogo']);
        });
    }
}
