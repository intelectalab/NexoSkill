<?php

declare(strict_types=1);

namespace App\Modules\Tenancy;

use App\Modules\Tenancy\Application\Contracts\Features;
use App\Modules\Tenancy\Application\UsedFeatures;
use App\Modules\Tenancy\Http\AppearanceController;
use App\Modules\Tenancy\Http\DetailsController;
use App\Modules\Tenancy\Http\EntranceController;
use App\Modules\Tenancy\Http\InstitutionController;
use App\Modules\Tenancy\Http\TemplateController;
use App\Modules\Tenancy\Http\WelcomeController;
use App\Shared\Tenancy\ResolveInstitution;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

final class TenancyModuleServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(Features::class, UsedFeatures::class);
    }

    public function boot(): void
    {
        // Por dirección, y alcanza para que un colegio entero abra la página a la vez
        Route::middleware(['throttle:3000,1', ResolveInstitution::class])->prefix('api/v1')->group(function (): void {
            Route::get('institution', InstitutionController::class);
        });

        Route::get('api/v1/institution/welcome', [WelcomeController::class, 'show'])->middleware(['institution', 'person']);

        Route::middleware(['institution', 'person:COORDINATOR', 'may:institution.manage'])->prefix('api/v1')->group(function (): void {
            Route::get('institution/details', [DetailsController::class, 'show']);
            Route::put('institution/details', [DetailsController::class, 'update']);
            Route::put('institution/kid-doors', [DetailsController::class, 'kidDoors']);
            Route::put('institution/appearance', AppearanceController::class)->middleware('plan:OWN_BRAND');
            Route::put('institution/template', [TemplateController::class, 'update']);
            Route::delete('institution/template', [TemplateController::class, 'reset']);
            Route::post('institution/logo', [AppearanceController::class, 'logo'])->middleware(['plan:OWN_BRAND', 'throttle:uploads']);
            Route::delete('institution/logo', [AppearanceController::class, 'removeLogo']);
            Route::post('institution/setup', [AppearanceController::class, 'finishSetup']);
            Route::put('institution/entrance', [EntranceController::class, 'update']);
            Route::post('institution/entrance/photo', [EntranceController::class, 'photo'])->middleware('throttle:uploads');
            Route::delete('institution/entrance/photo', [EntranceController::class, 'removePhoto']);
            Route::put('institution/welcome', [WelcomeController::class, 'update']);
            Route::post('institution/welcome/photo', [WelcomeController::class, 'photo'])->middleware('throttle:uploads');
            Route::delete('institution/welcome/photo', [WelcomeController::class, 'removePhoto']);
        });
    }
}
