<?php

declare(strict_types=1);

namespace App\Modules\Platform;

use App\Modules\Ai\Domain\Events\CreditsOrdered;
use App\Modules\Billing\Application\Contracts\PlanCoupons;
use App\Modules\Billing\Domain\Events\PlanWanted;
use App\Modules\Files\Domain\Events\ServerFull;
use App\Modules\Platform\Application\CheckServices;
use App\Modules\Platform\Application\Contracts\TransferBook;
use App\Modules\Platform\Application\MorningReport;
use App\Modules\Platform\Application\ReceiveCreditOrder;
use App\Modules\Platform\Application\ReceivePlanRequest;
use App\Modules\Platform\Application\ReceivePresentation;
use App\Modules\Platform\Application\ReceiveServerFull;
use App\Modules\Platform\Application\ReceiveTicket;
use App\Modules\Platform\Application\WatchTeamTickets;
use App\Modules\Platform\Console\SavePlatformAdmin;
use App\Modules\Platform\Console\WatchPlatform;
use App\Modules\Platform\Domain\SiteImage;
use App\Modules\Platform\Http\AddressController;
use App\Modules\Platform\Http\CertificateAddressController;
use App\Modules\Platform\Http\ClientController;
use App\Modules\Platform\Http\ComplaintController;
use App\Modules\Platform\Http\CreditController;
use App\Modules\Platform\Http\DashboardController;
use App\Modules\Platform\Http\EnsurePlatformAdmin;
use App\Modules\Platform\Http\EnsureTeamMay;
use App\Modules\Platform\Http\HelpController;
use App\Modules\Platform\Http\InstitutionController;
use App\Modules\Platform\Http\LandingController;
use App\Modules\Platform\Http\LeadCampaignController;
use App\Modules\Platform\Http\LeadController;
use App\Modules\Platform\Http\NewsController;
use App\Modules\Platform\Http\PlanController;
use App\Modules\Platform\Http\PlanCouponController;
use App\Modules\Platform\Http\PlatformSession;
use App\Modules\Platform\Http\PostController;
use App\Modules\Platform\Http\SessionController;
use App\Modules\Platform\Http\SignupController;
use App\Modules\Platform\Http\SiteController;
use App\Modules\Platform\Http\SiteFileController;
use App\Modules\Platform\Http\StatusController;
use App\Modules\Platform\Http\StyleController;
use App\Modules\Platform\Http\SupportController;
use App\Modules\Platform\Http\TeamController;
use App\Modules\Platform\Infrastructure\DatabaseProbe;
use App\Modules\Platform\Infrastructure\HttpProbe;
use App\Modules\Platform\Infrastructure\Incidents;
use App\Modules\Platform\Infrastructure\PlanCouponStore;
use App\Modules\Platform\Infrastructure\QueueHeartbeat;
use App\Modules\Platform\Infrastructure\QueueProbe;
use App\Modules\Platform\Infrastructure\RedisProbe;
use App\Modules\Platform\Infrastructure\SocketProbe;
use App\Modules\Platform\Infrastructure\Transfers;
use App\Modules\Support\Domain\Events\TeamNeeded;
use App\Modules\Teachers\Domain\Events\PresentationAnswered;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Queue\Events\JobFailed;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

final class PlatformServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(TransferBook::class, Transfers::class);
        $this->app->bind(PlanCoupons::class, PlanCouponStore::class);
        $this->app->bind(CheckServices::class, fn (): CheckServices => new CheckServices([
            new DatabaseProbe,
            new RedisProbe,
            new QueueProbe,
            new HttpProbe('math', config()->string('services.math.url').'/health'),
            new SocketProbe('antivirus', config()->string('services.clamav.host'), config()->integer('services.clamav.port')),
            // En producción no se enciende mientras ninguna pantalla lo use
            ...(config()->string('services.realtime.url') === '' ? [] : [new HttpProbe('realtime', config()->string('services.realtime.url').'/up')]),
        ]));

        $this->callAfterResolving(Schedule::class, function (Schedule $schedule): void {
            $schedule->job(new QueueHeartbeat)->everyTenSeconds();
            $schedule->job(new WatchTeamTickets)->everyFiveMinutes();
            $schedule->job(new MorningReport)->dailyAt('08:00')->timezone('America/Lima');
        });
    }

    public function boot(): void
    {
        if ($this->app->runningInConsole()) {
            $this->commands([SavePlatformAdmin::class, WatchPlatform::class]);
        }

        Event::listen(TeamNeeded::class, [ReceiveTicket::class, 'handle']);
        Event::listen(PresentationAnswered::class, [ReceivePresentation::class, 'handle']);
        Event::listen(PlanWanted::class, [ReceivePlanRequest::class, 'handle']);
        Event::listen(ServerFull::class, [ReceiveServerFull::class, 'handle']);
        Event::listen(CreditsOrdered::class, [ReceiveCreditOrder::class, 'handle']);
        Event::listen(JobFailed::class, fn () => Incidents::add(Incidents::JOBS));

        // Tiene que correr antes que la sesión de Laravel, que se crea con la configuración que encuentre.
        $this->app->make(Kernel::class)->prependToMiddlewarePriority(PlatformSession::class);

        Route::middleware('throttle:60,1')->prefix('api/v1')->group(function (): void {
            Route::get('status', StatusController::class);
        });

        // Novedades del producto: las lee quien trabaja en una institución, no sus alumnos ni sus familias
        Route::middleware(['institution', 'person:TEACHER,COORDINATOR'])->get('api/v1/news', [NewsController::class, 'visible']);

        // Las imágenes y los archivos que el equipo de NexoSkill pone en su blog y en sus respuestas
        Route::middleware('throttle:900,1')->get('api/v1/site/files/{file}', [SiteFileController::class, 'show'])->whereUuid('file');

        // Un colegio entero sale a Internet con la misma dirección: el límite es más amplio
        Route::middleware('throttle:900,1')->prefix('api/v1/landing')->group(function (): void {
            Route::get('', [LandingController::class, 'show']);
            Route::get('images/{box}', [LandingController::class, 'image'])->whereIn('box', SiteImage::boxes());
            Route::post('leads', [LeadController::class, 'ask'])->middleware('throttle:leads');
            // Desde un correo, y el botón de Gmail la pide sin abrir la página: la firma hace de permiso
            Route::prefix('baja/{lead}/{send}')->whereUuid(['lead', 'send'])->middleware('signed:relative')->group(function (): void {
                Route::get('/', [LeadCampaignController::class, 'leaving'])->name('platform.leads.leave');
                Route::post('/', [LeadCampaignController::class, 'leave']);
            });
            Route::post('signup', [SignupController::class, 'ask']);
            Route::post('signup/check', [SignupController::class, 'check'])->middleware('throttle:60,1');
            Route::post('signup/confirm', [SignupController::class, 'confirm'])->middleware('throttle:20,1');
            Route::get('certificates/{code}', CertificateAddressController::class)->where('code', '[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}')->middleware('throttle:certificates');
            Route::get('posts', [PostController::class, 'index']);
            Route::get('posts/images/{name}', [PostController::class, 'image'])->whereUuid('name');
            Route::get('posts/{slug}', [PostController::class, 'show'])->where('slug', '[a-z0-9-]{1,80}');
            Route::post('complaints', [ComplaintController::class, 'store'])->middleware('throttle:complaints');
        });

        Route::domain(config()->string('tenancy.domain'))->middleware('throttle:900,1')->get('{path?}', SiteController::class)->where('path', SiteController::PATHS);

        Route::get('internal/address', AddressController::class);

        Route::domain(config()->string('tenancy.admin_host'))->prefix('api/v1/platform')
            ->middleware(['throttle:120,1', PlatformSession::class, 'web'])
            ->group(function (): void {
                Route::get('session', [SessionController::class, 'show']);
                Route::post('session', [SessionController::class, 'store']);
                Route::post('session/code', [SessionController::class, 'confirm']);
                Route::delete('session', [SessionController::class, 'destroy']);

                Route::post('team/accept', [TeamController::class, 'accept'])->middleware('throttle:10,1');

                Route::middleware(EnsurePlatformAdmin::class)->group(function (): void {
                    // Lo usan los artículos y las respuestas
                    Route::post('site-files', [SiteFileController::class, 'store'])->middleware(EnsureTeamMay::class.':site,support');

                    Route::middleware(EnsureTeamMay::class.':site')->group(function (): void {
                        Route::put('landing', [LandingController::class, 'update']);
                        Route::post('landing/images/{box}', [LandingController::class, 'storeImage'])->whereIn('box', SiteImage::boxes());
                        Route::put('landing/images/{box}', [LandingController::class, 'describeImage'])->whereIn('box', SiteImage::boxes());
                        Route::delete('landing/images/{box}', [LandingController::class, 'removeImage'])->whereIn('box', SiteImage::boxes());
                        Route::get('news', [NewsController::class, 'index']);
                        Route::post('news', [NewsController::class, 'save']);
                        Route::put('news/{news}', [NewsController::class, 'save'])->whereUuid('news');
                        Route::delete('news/{news}', [NewsController::class, 'destroy'])->whereUuid('news');
                        Route::get('posts', [PostController::class, 'all']);
                        Route::post('posts', [PostController::class, 'save']);
                        Route::put('posts/{post}', [PostController::class, 'save'])->whereUuid('post');
                        Route::delete('posts/{post}', [PostController::class, 'destroy'])->whereUuid('post');
                        Route::post('posts/{post}/image', [PostController::class, 'storeImage'])->whereUuid('post');
                        Route::delete('posts/{post}/image', [PostController::class, 'removeImage'])->whereUuid('post');
                    });

                    Route::prefix('help')->middleware(EnsureTeamMay::class.':help')->group(function (): void {
                        Route::get('/', [HelpController::class, 'index']);
                        Route::post('/', [HelpController::class, 'save']);
                        Route::put('{article}', [HelpController::class, 'save'])->whereUuid('article');
                        Route::delete('{article}', [HelpController::class, 'destroy'])->whereUuid('article');
                    });

                    Route::get('institutions', [InstitutionController::class, 'index'])->middleware(EnsureTeamMay::class.':institutions.view');
                    Route::middleware(EnsureTeamMay::class.':institutions.edit')->group(function (): void {
                        Route::post('institutions', [InstitutionController::class, 'store']);
                        Route::get('institutions/{institution}/style', [StyleController::class, 'show'])->whereUuid('institution');
                        Route::put('institutions/{institution}/style', [StyleController::class, 'update'])->whereUuid('institution');
                        Route::put('institutions/{institution}/embed-sites', [StyleController::class, 'sites'])->whereUuid('institution');
                        Route::get('styles', [StyleController::class, 'index']);
                        Route::post('styles', [StyleController::class, 'store']);
                        Route::put('styles/{style}/shared', [StyleController::class, 'share'])->whereUuid('style');
                        Route::delete('styles/{style}', [StyleController::class, 'destroy'])->whereUuid('style');
                        Route::put('institutions/{institution}', [InstitutionController::class, 'update'])->whereUuid('institution');
                        Route::post('institutions/{institution}/suspend', [InstitutionController::class, 'suspend'])->whereUuid('institution');
                        Route::post('institutions/{institution}/reactivate', [InstitutionController::class, 'reactivate'])->whereUuid('institution');
                        Route::post('institutions/{institution}/administrators', [InstitutionController::class, 'inviteAdministrator'])->whereUuid('institution');
                        Route::post('institutions/{institution}/administrators/phone', [InstitutionController::class, 'forgetAdministratorPhone'])->whereUuid('institution');
                    });

                    Route::get('credits', [CreditController::class, 'index'])->middleware(EnsureTeamMay::class.':plans,billing');
                    Route::put('credits', [CreditController::class, 'save'])->middleware(EnsureTeamMay::class.':plans');
                    Route::get('plans', [PlanController::class, 'index'])->middleware(EnsureTeamMay::class.':plans,billing');
                    Route::get('plan-coupons', [PlanCouponController::class, 'index'])->middleware(EnsureTeamMay::class.':plans,billing');
                    Route::middleware(EnsureTeamMay::class.':plans')->group(function (): void {
                        Route::post('plan-coupons', [PlanCouponController::class, 'save']);
                        Route::put('plan-coupons/{coupon}', [PlanCouponController::class, 'save'])->whereUuid('coupon');
                        Route::post('plans', [PlanController::class, 'save']);
                        Route::put('plans/margin', [PlanController::class, 'margin']);
                        Route::put('plans/{plan}', [PlanController::class, 'save'])->whereUuid('plan');
                        Route::post('plans/{plan}/announce', [PlanController::class, 'announce'])->whereUuid('plan');
                        Route::put('clients/{client}/plan', [PlanController::class, 'put'])->whereUuid('client');
                        Route::post('clients/{client}/grants', [PlanController::class, 'grant'])->whereUuid('client');
                        Route::delete('clients/{client}/grants/{grant}', [PlanController::class, 'removeGrant'])->whereUuid(['client', 'grant']);
                    });
                    Route::middleware(EnsureTeamMay::class.':institutions.view,billing,plans')->group(function (): void {
                        Route::get('clients', [PlanController::class, 'clients']);
                        Route::get('teachers', [PlanController::class, 'teachers']);
                        Route::get('clients/{client}', [PlanController::class, 'client'])->whereUuid('client');
                    });
                    // Trae nombres de alumnos: solo para quien cobra
                    Route::get('clients/{client}/students/{month}', [PlanController::class, 'students'])->whereUuid('client')->middleware(EnsureTeamMay::class.':billing');
                    Route::middleware(EnsureTeamMay::class.':billing')->group(function (): void {
                        Route::get('money', [PlanController::class, 'money']);
                        Route::post('credits/gifts', [CreditController::class, 'gift']);
                        Route::prefix('credits/purchases/{purchase}')->whereUuid('purchase')->group(function (): void {
                            Route::post('confirm', [CreditController::class, 'confirm']);
                            Route::post('reject', [CreditController::class, 'reject']);
                            Route::post('refund', [CreditController::class, 'refund']);
                        });
                        Route::post('clients/{client}/payments', [PlanController::class, 'pay'])->whereUuid('client');
                        Route::post('clients/{client}/payments/{payment}/void', [PlanController::class, 'void'])->whereUuid(['client', 'payment']);
                    });

                    Route::prefix('support')->middleware(EnsureTeamMay::class.':support')->group(function (): void {
                        Route::get('/', [SupportController::class, 'index']);
                        Route::post('/', [SupportController::class, 'take']);
                        Route::get('report', [SupportController::class, 'report'])->middleware(EnsureTeamMay::class.':support.all');
                        Route::get('clients', [SupportController::class, 'clients']);
                        Route::get('clients/{client}/people', [SupportController::class, 'people'])->whereUuid('client');
                        Route::get('files/{file}', [SupportController::class, 'textFile'])->whereUuid('file');
                        Route::get('setup', [SupportController::class, 'setup']);
                        Route::middleware(EnsureTeamMay::class.':support.setup')->group(function (): void {
                            Route::post('setup/areas', [SupportController::class, 'saveArea']);
                            Route::put('setup/areas/{area}', [SupportController::class, 'saveArea'])->whereUuid('area');
                            Route::delete('setup/areas/{area}', [SupportController::class, 'removeArea'])->whereUuid('area');
                            Route::put('setup/people/{person}', [SupportController::class, 'away'])->whereUuid('person');
                            Route::put('setup/holidays', [SupportController::class, 'saveHolidays']);
                            Route::post('setup/replies', [SupportController::class, 'saveReply']);
                            Route::put('setup/replies/{reply}', [SupportController::class, 'saveReply'])->whereUuid('reply');
                            Route::delete('setup/replies/{reply}', [SupportController::class, 'removeReply'])->whereUuid('reply');
                        });
                        Route::get('{ticket}', [SupportController::class, 'show'])->whereUuid('ticket');
                        Route::post('{ticket}', [SupportController::class, 'say'])->whereUuid('ticket');
                        Route::put('{ticket}', [SupportController::class, 'change'])->whereUuid('ticket');
                        Route::post('{ticket}/merge', [SupportController::class, 'merge'])->whereUuid('ticket');
                        Route::get('{ticket}/visit', [SupportController::class, 'visit'])->whereUuid('ticket');
                        Route::post('{ticket}/visit', [SupportController::class, 'askVisit'])->whereUuid('ticket');
                        Route::post('{ticket}/visit/open', [SupportController::class, 'openVisit'])->whereUuid('ticket');
                        Route::delete('{ticket}/visit', [SupportController::class, 'closeVisit'])->whereUuid('ticket');
                    });

                    Route::prefix('leads')->middleware(EnsureTeamMay::class.':leads')->group(function (): void {
                        Route::post('{lead}/client', [LeadController::class, 'client'])->whereUuid('lead')->middleware(EnsureTeamMay::class.':institutions.edit,trials');
                        LeadCampaignController::routes();
                        LeadController::routes();
                    });

                    // Cada parte del panel pide su propio permiso
                    Route::get('dashboard', DashboardController::class);
                    Route::prefix('crm')->middleware(EnsureTeamMay::class.':leads')->group(function (): void {
                        Route::get('tasks', [ClientController::class, 'tasks']);
                        Route::get('clients', [ClientController::class, 'index']);
                        Route::prefix('clients/{client}')->whereUuid(['client', 'row'])->group(function (): void {
                            Route::get('/', [ClientController::class, 'show']);
                            Route::put('/', [ClientController::class, 'save']);
                            Route::post('notes', [ClientController::class, 'note']);
                            Route::post('mail', [ClientController::class, 'mail'])->middleware('throttle:30,1');
                            Route::post('tasks', [ClientController::class, 'task']);
                            Route::put('tasks/{row}', [ClientController::class, 'task']);
                            Route::delete('tasks/{row}', [ClientController::class, 'removeTask']);
                            Route::post('contacts', [ClientController::class, 'contact']);
                            Route::put('contacts/{row}', [ClientController::class, 'contact']);
                            Route::delete('contacts/{row}', [ClientController::class, 'removeContact']);
                        });
                    });

                    Route::middleware(EnsureTeamMay::class.':complaints')->group(function (): void {
                        Route::get('complaints', [ComplaintController::class, 'index']);
                        Route::post('complaints/{complaint}/answer', [ComplaintController::class, 'answer'])->whereUuid('complaint');
                    });

                    Route::prefix('team')->middleware(EnsureTeamMay::class.':team')->group(function (): void {
                        Route::get('/', [TeamController::class, 'index']);
                        Route::get('audit', [TeamController::class, 'audit']);
                        Route::post('/', [TeamController::class, 'invite'])->middleware('throttle:20,1');
                        Route::put('{person}', [TeamController::class, 'update'])->whereUuid('person');
                        Route::post('{person}/invite', [TeamController::class, 'again'])->whereUuid('person')->middleware('throttle:20,1');
                        Route::post('{person}/phone', [TeamController::class, 'forgetPhone'])->whereUuid('person');
                        Route::post('roles', [TeamController::class, 'saveRole']);
                        Route::put('roles/{role}', [TeamController::class, 'saveRole'])->whereUuid('role');
                        Route::delete('roles/{role}', [TeamController::class, 'removeRole'])->whereUuid('role');
                    });
                });
            });
    }
}
