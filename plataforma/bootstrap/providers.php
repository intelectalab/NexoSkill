<?php

declare(strict_types=1);

use App\Modules\Identity\IdentityServiceProvider;
use App\Modules\Platform\PlatformServiceProvider;
use App\Modules\Tenancy\TenancyModuleServiceProvider;
use App\Providers\AppServiceProvider;
use App\Shared\Tenancy\TenancyServiceProvider;

return [
    AppServiceProvider::class,
    TenancyServiceProvider::class,
    PlatformServiceProvider::class,
    IdentityServiceProvider::class,
    TenancyModuleServiceProvider::class,
];
