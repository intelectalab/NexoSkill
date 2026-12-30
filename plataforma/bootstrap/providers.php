<?php

declare(strict_types=1);

use App\Modules\Agenda\AgendaServiceProvider;
use App\Modules\Ai\AiServiceProvider;
use App\Modules\Assessment\AssessmentServiceProvider;
use App\Modules\Billing\BillingServiceProvider;
use App\Modules\Certificates\CertificatesServiceProvider;
use App\Modules\Courses\CoursesServiceProvider;
use App\Modules\Family\FamilyServiceProvider;
use App\Modules\Files\FilesServiceProvider;
use App\Modules\Identity\IdentityServiceProvider;
use App\Modules\Kinder\KinderServiceProvider;
use App\Modules\LiveGames\LiveGamesServiceProvider;
use App\Modules\Lti\LtiServiceProvider;
use App\Modules\Messages\MessagesServiceProvider;
use App\Modules\MockExams\MockExamsServiceProvider;
use App\Modules\Notices\NoticesServiceProvider;
use App\Modules\Participation\ParticipationServiceProvider;
use App\Modules\Platform\PlatformServiceProvider;
use App\Modules\Practice\PracticeServiceProvider;
use App\Modules\Questions\QuestionsServiceProvider;
use App\Modules\Reports\ReportsServiceProvider;
use App\Modules\Rewards\RewardsServiceProvider;
use App\Modules\Sales\SalesServiceProvider;
use App\Modules\Scorm\ScormServiceProvider;
use App\Modules\Support\SupportServiceProvider;
use App\Modules\Teachers\TeachersServiceProvider;
use App\Modules\Tenancy\TenancyModuleServiceProvider;
use App\Modules\Training\TrainingServiceProvider;
use App\Providers\AppServiceProvider;
use App\Shared\Tenancy\TenancyServiceProvider;

return [
    AppServiceProvider::class,
    TenancyServiceProvider::class,
    PlatformServiceProvider::class,
    IdentityServiceProvider::class,
    BillingServiceProvider::class,
    FilesServiceProvider::class,
    CoursesServiceProvider::class,
    AssessmentServiceProvider::class,
    ParticipationServiceProvider::class,
    QuestionsServiceProvider::class,
    PracticeServiceProvider::class,
    CertificatesServiceProvider::class,
    RewardsServiceProvider::class,
    MockExamsServiceProvider::class,
    NoticesServiceProvider::class,
    AgendaServiceProvider::class,
    KinderServiceProvider::class,
    LiveGamesServiceProvider::class,
    LtiServiceProvider::class,
    AiServiceProvider::class,
    MessagesServiceProvider::class,
    FamilyServiceProvider::class,
    ReportsServiceProvider::class,
    SupportServiceProvider::class,
    SalesServiceProvider::class,
    ScormServiceProvider::class,
    TeachersServiceProvider::class,
    TenancyModuleServiceProvider::class,
    TrainingServiceProvider::class,
];
