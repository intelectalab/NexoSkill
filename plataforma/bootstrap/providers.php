<?php

declare(strict_types=1);

use App\Modules\Assessment\AssessmentServiceProvider;
use App\Modules\Courses\CoursesServiceProvider;
use App\Modules\Files\FilesServiceProvider;
use App\Modules\Identity\IdentityServiceProvider;
use App\Modules\Participation\ParticipationServiceProvider;
use App\Modules\Platform\PlatformServiceProvider;
use App\Modules\Practice\PracticeServiceProvider;
use App\Modules\Questions\QuestionsServiceProvider;
use App\Modules\Tenancy\TenancyModuleServiceProvider;
use App\Providers\AppServiceProvider;
use App\Shared\Tenancy\TenancyServiceProvider;

return [
    AppServiceProvider::class,
    TenancyServiceProvider::class,
    PlatformServiceProvider::class,
    IdentityServiceProvider::class,
    FilesServiceProvider::class,
    CoursesServiceProvider::class,
    AssessmentServiceProvider::class,
    ParticipationServiceProvider::class,
    QuestionsServiceProvider::class,
    PracticeServiceProvider::class,
    TenancyModuleServiceProvider::class,
];
