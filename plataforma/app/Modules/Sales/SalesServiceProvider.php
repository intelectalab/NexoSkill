<?php

declare(strict_types=1);

namespace App\Modules\Sales;

use App\Modules\Assessment\Domain\Events\GradeChanged;
use App\Modules\Courses\Application\Contracts\CourseSales;
use App\Modules\Courses\Application\Contracts\PaidModules;
use App\Modules\Courses\Application\Contracts\SeatHolds;
use App\Modules\Courses\Domain\Events\CourseCopied;
use App\Modules\Courses\Domain\Events\CoursePublished;
use App\Modules\Courses\Domain\Events\EnrolledByHand;
use App\Modules\Courses\Domain\Events\StudentRemoved;
use App\Modules\Courses\Domain\Events\WorkFinished;
use App\Modules\Questions\Domain\Events\AnswersGraded;
use App\Modules\Sales\Application\CheckOnlinePayments;
use App\Modules\Sales\Application\Contracts\PastSales;
use App\Modules\Sales\Application\Contracts\PaymentDates;
use App\Modules\Sales\Application\CopyOffer;
use App\Modules\Sales\Application\CourseSale;
use App\Modules\Sales\Application\DuePayments;
use App\Modules\Sales\Application\FillSoldModules;
use App\Modules\Sales\Application\LeadMail;
use App\Modules\Sales\Application\ModuleAccess;
use App\Modules\Sales\Application\OverduePayments;
use App\Modules\Sales\Application\RaiseMonthly;
use App\Modules\Sales\Application\Readiness;
use App\Modules\Sales\Application\RemindInstallments;
use App\Modules\Sales\Application\RenewPlans;
use App\Modules\Sales\Application\Takings;
use App\Modules\Sales\Application\WhenEnrolledByHand;
use App\Modules\Sales\Domain\OnlineGateway;
use App\Modules\Sales\Domain\RedirectGateway;
use App\Modules\Sales\Http\CampaignController;
use App\Modules\Sales\Http\CatalogController;
use App\Modules\Sales\Http\CompanyController;
use App\Modules\Sales\Http\CompanyDoorController;
use App\Modules\Sales\Http\LeadController;
use App\Modules\Sales\Http\LevelController;
use App\Modules\Sales\Http\MonthlyController;
use App\Modules\Sales\Http\OnlineController;
use App\Modules\Sales\Http\PlanController;
use App\Modules\Sales\Http\SalesController;
use App\Modules\Sales\Http\WebController;
use App\Modules\Sales\Http\WebDesignController;
use App\Modules\Sales\Http\WebPageController;
use App\Modules\Sales\Infrastructure\Culqi;
use App\Modules\Sales\Infrastructure\MercadoPago;
use App\Shared\Outbox\OutboxHandler;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** Los cursos que una institución le vende a sus alumnos. */
final class SalesServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->tag(LeadMail::class, OutboxHandler::TAG);
        $this->app->bind(SeatHolds::class, OverduePayments::class);
        $this->app->bind(CourseSales::class, CourseSale::class);
        $this->app->bind(PaidModules::class, ModuleAccess::class);
        $this->app->bind(PaymentDates::class, DuePayments::class);
        $this->app->bind(OnlineGateway::class, Culqi::class);
        $this->app->bind(RedirectGateway::class, MercadoPago::class);
        $this->app->bind(PastSales::class, Takings::class);
    }

    public function boot(): void
    {
        Event::listen(CourseCopied::class, [CopyOffer::class, 'handle']);
        Event::listen(EnrolledByHand::class, [WhenEnrolledByHand::class, 'entered']);
        Event::listen(CoursePublished::class, [FillSoldModules::class, 'handle']);
        foreach ([WorkFinished::class, GradeChanged::class, AnswersGraded::class] as $event) {
            Event::listen($event, [Readiness::class, 'worked']);
        }
        Event::listen(StudentRemoved::class, [WhenEnrolledByHand::class, 'left']);
        $this->callAfterResolving(Schedule::class, fn (Schedule $schedule) => $schedule->job(new RemindInstallments)->dailyAt('09:00')->timezone('America/Lima'));
        $this->callAfterResolving(Schedule::class, fn (Schedule $schedule) => $schedule->job(new RaiseMonthly)->dailyAt('08:30')->timezone('America/Lima'));
        // De madrugada: al terminar un plan se cierran cursos, y a esa hora casi nadie está rindiendo algo
        $this->callAfterResolving(Schedule::class, fn (Schedule $schedule) => $schedule->job(new RenewPlans)->dailyAt('03:30')->timezone('America/Lima'));
        $this->callAfterResolving(Schedule::class, fn (Schedule $schedule) => $schedule->job(new CheckOnlinePayments)->everyFiveMinutes());
        // Sin cuenta: ni para llenar la lista ni para insistir con los datos de otra persona
        RateLimiter::for('leads', fn (Request $request): array => [
            Limit::perHour(20)->by('leads|'.$request->ip()),
            Limit::perDay(5)->by('leads|'.mb_strtolower($request->string('email')->trim()->value() ?: $request->string('phone')->trim()->value() ?: (string) $request->ip())),
        ]);
        RateLimiter::for('company-door', fn (Request $request): Limit => Limit::perMinute(30)->by('company-door|'.$request->ip()));
        RateLimiter::for('purchases', fn (Request $request): Limit => Limit::perMinute(20)->by('purchases|'.$request->session()->getId()));

        Route::prefix('api/v1')->middleware('institution')->group(function (): void {
            Route::get('web', [WebController::class, 'show']);
            Route::get('web/page', [WebController::class, 'shell']);
            Route::get('web/legal', [WebController::class, 'legal']);
            Route::get('web/files/{file}', [WebController::class, 'textFile'])->whereUuid('file');
            Route::get('web/pictures/{picture}', [WebController::class, 'picture'])->whereUuid('picture');
            Route::post('web/leads', [WebController::class, 'store'])->middleware('throttle:leads');
            // Desde un correo, y el botón de Gmail la pide sin abrir la página: la firma hace de permiso
            Route::prefix('baja/{lead}/{send}')->whereUuid(['lead', 'send'])->middleware(['signed:relative', 'throttle:60,1'])->group(function (): void {
                Route::get('/', [CampaignController::class, 'leaving'])->name('leads.leave');
                Route::post('/', [CampaignController::class, 'leave'])->withoutMiddleware(ValidateCsrfToken::class);
            });
            Route::post('company-door/look', [CompanyDoorController::class, 'look'])->middleware('throttle:company-door');
            Route::post('company-door/again', [CompanyDoorController::class, 'again'])->middleware('throttle:company-door');

            Route::middleware('person:STUDENT')->group(function (): void {
                Route::get('catalog', [CatalogController::class, 'index']);
                Route::put('catalog/interest', [CatalogController::class, 'interest'])->middleware('throttle:purchases');
                Route::get('catalog/level', [LevelController::class, 'show']);
                Route::post('catalog/level', [LevelController::class, 'start'])->middleware('throttle:purchases');
                Route::post('catalog/level/{test}/questions/{question}', [LevelController::class, 'answer'])->whereUuid(['test', 'question']);
                Route::post('catalog/quote', [CatalogController::class, 'quote'])->middleware('throttle:purchases');
                Route::post('catalog/bundles/{bundle}', [CatalogController::class, 'buyBundle'])->whereUuid('bundle')->middleware('throttle:purchases');
                Route::post('catalog/plans/{plan}', [CatalogController::class, 'subscribe'])->whereUuid('plan')->middleware('throttle:purchases');
                Route::post('plan/courses', [CatalogController::class, 'choose'])->middleware('throttle:purchases');
                Route::post('plan/cancel', [CatalogController::class, 'cancelPlan']);
                Route::post('plan/resume', [CatalogController::class, 'resumePlan']);
                Route::post('catalog/{course}', [CatalogController::class, 'buy'])->whereUuid('course')->middleware('throttle:purchases');
                Route::post('catalog/{course}/wait', [CatalogController::class, 'wait'])->whereUuid('course')->middleware('throttle:purchases');
                Route::post('catalog/{course}/trial', [CatalogController::class, 'tryOut'])->whereUuid('course')->middleware('throttle:purchases');
                Route::get('purchases', [CatalogController::class, 'purchases']);
                Route::post('purchases/receipts', [CatalogController::class, 'receipt'])->middleware('throttle:uploads');
                Route::post('purchases/{order}/payment', [CatalogController::class, 'report'])->whereUuid('order')->middleware('throttle:purchases');
                Route::get('purchases/{order}/online', [OnlineController::class, 'form'])->whereUuid('order');
                Route::post('purchases/{order}/online', [OnlineController::class, 'pay'])->whereUuid('order');
                Route::post('purchases/{order}/online/leave', [OnlineController::class, 'leave'])->whereUuid('order');
                Route::post('purchases/{order}/online/back', [OnlineController::class, 'back'])->whereUuid('order')->middleware('throttle:60,1');
                Route::post('purchases/{order}/cancel', [CatalogController::class, 'cancel'])->whereUuid('order');
            });

            // Lo que se paga cada mes: lo ve quien lo paga, venda cursos la institución o no
            Route::middleware('person:STUDENT')->prefix('monthly')->group(function (): void {
                Route::get('/', [MonthlyController::class, 'mine']);
                Route::get('{charge}/online', [MonthlyController::class, 'form'])->whereUuid('charge');
                Route::post('{charge}/online', [MonthlyController::class, 'pay'])->whereUuid('charge');
                Route::post('{charge}/online/leave', [MonthlyController::class, 'leave'])->whereUuid('charge');
                Route::post('{charge}/online/back', [MonthlyController::class, 'back'])->whereUuid('charge')->middleware('throttle:60,1');
            });
            Route::middleware('person:PARENT')->prefix('family/{student}/monthly')->whereUuid(['student', 'charge'])->group(function (): void {
                Route::get('/', [MonthlyController::class, 'ofChild']);
                Route::get('{charge}/online', [MonthlyController::class, 'childForm']);
                Route::post('{charge}/online', [MonthlyController::class, 'payChild']);
                Route::post('{charge}/online/leave', [MonthlyController::class, 'leaveChild']);
                Route::post('{charge}/online/back', [MonthlyController::class, 'backChild'])->middleware('throttle:60,1');
            });

            // Es de toda la institución, venda cursos o no
            Route::prefix('institution/web')->middleware(['person:COORDINATOR', 'may:institution.manage'])->group(function (): void {
                Route::get('designs', [WebDesignController::class, 'index']);
                Route::post('designs', [WebDesignController::class, 'store']);
                Route::delete('designs/{design}', [WebDesignController::class, 'destroy'])->whereUuid('design');
                Route::get('/', [WebPageController::class, 'show']);
                Route::put('/', [WebPageController::class, 'save']);
                Route::put('open', [WebPageController::class, 'turn']);
                Route::post('publish', [WebPageController::class, 'publish']);
                Route::get('versions', [WebPageController::class, 'versions']);
                Route::post('versions/{version}', [WebPageController::class, 'bringBack'])->whereUuid('version');
            });

            Route::prefix('sales')->middleware(['person:COORDINATOR', 'may:sales.manage'])->group(function (): void {
                Route::get('/', [SalesController::class, 'index']);
                Route::post('/', [SalesController::class, 'store']);
                Route::post('receipts', [CatalogController::class, 'receipt'])->middleware('throttle:uploads');
                Route::get('summary', [SalesController::class, 'summary']);
                Route::get('filters', [SalesController::class, 'filters']);
                Route::get('export', [SalesController::class, 'sheet'])->middleware('throttle:20,1');
                Route::get('offers', [SalesController::class, 'offers']);
                Route::get('offers/{course}', [SalesController::class, 'offer'])->whereUuid('course');
                Route::put('offers/{course}', [SalesController::class, 'price'])->whereUuid('course')->middleware('plan:SALES');
                Route::put('offers/{course}/modules', [SalesController::class, 'modules'])->whereUuid('course')->middleware('plan:SALES');
                Route::get('receivables', [SalesController::class, 'receivables']);
                Route::get('receivables/export', [SalesController::class, 'receivablesSheet'])->middleware('throttle:20,1');
                Route::prefix('receivables/{due}')->whereUuid('due')->group(function (): void {
                    Route::post('pay', [SalesController::class, 'collect']);
                    Route::post('remind', [SalesController::class, 'remind']);
                    Route::post('move', [SalesController::class, 'move']);
                    Route::post('drop', [SalesController::class, 'drop']);
                });
                Route::prefix('monthly')->whereUuid('charge')->group(function (): void {
                    Route::get('/', [MonthlyController::class, 'index']);
                    Route::put('/', [MonthlyController::class, 'save']);
                    Route::post('{charge}/pay', [MonthlyController::class, 'collect']);
                    Route::post('{charge}/undo', [MonthlyController::class, 'undo']);
                    Route::post('{charge}/extend', [MonthlyController::class, 'extend']);
                });
                Route::put('instructions', [SalesController::class, 'explain']);
                Route::post('prices', [SalesController::class, 'raise']);
                Route::get('online', [OnlineController::class, 'show']);
                Route::put('online', [OnlineController::class, 'connect'])->middleware('plan:SALES');
                Route::delete('online', [OnlineController::class, 'disconnect']);
                Route::post('online/test', [OnlineController::class, 'test']);
                Route::put('overdue', [SalesController::class, 'onOverdue']);
                Route::post('bundles', [SalesController::class, 'bundle'])->middleware('plan:SALES');
                Route::put('bundles/{bundle}', [SalesController::class, 'bundle'])->whereUuid('bundle');
                Route::get('plans', [PlanController::class, 'index']);
                Route::post('plans', [PlanController::class, 'save'])->middleware('plan:SALES');
                Route::put('plans/{plan}', [PlanController::class, 'save'])->whereUuid('plan');
                Route::post('plans/{plan}/people', [PlanController::class, 'register'])->whereUuid('plan');
                Route::get('subscriptions', [PlanController::class, 'people']);
                Route::post('subscriptions/{subscription}/cancel', [PlanController::class, 'cancel'])->whereUuid('subscription');
                Route::post('subscriptions/{subscription}/resume', [PlanController::class, 'resume'])->whereUuid('subscription');
                Route::get('coupons', [SalesController::class, 'coupons']);
                Route::post('coupons', [SalesController::class, 'coupon'])->middleware('plan:SALES');
                Route::put('coupons/{coupon}', [SalesController::class, 'coupon'])->whereUuid('coupon');
                Route::prefix('leads')->group(function (): void {
                    CampaignController::routes();
                    LeadController::routes();
                });
                Route::get('companies', [CompanyController::class, 'index']);
                Route::post('companies', [CompanyController::class, 'store']);
                Route::prefix('companies/{company}')->whereUuid(['company', 'deal', 'student'])->group(function (): void {
                    Route::get('/', [CompanyController::class, 'show']);
                    Route::put('/', [CompanyController::class, 'update']);
                    Route::delete('/', [CompanyController::class, 'destroy']);
                    Route::post('access', [CompanyDoorController::class, 'send'])->middleware('throttle:20,1');
                    Route::delete('access', [CompanyDoorController::class, 'close']);
                    Route::put('deals/{deal}/informed', [CompanyDoorController::class, 'informed']);
                    Route::post('deals', [CompanyController::class, 'enroll'])->middleware('throttle:uploads');
                    Route::post('deals/{deal}/workers', [CompanyController::class, 'add'])->middleware('throttle:uploads');
                    Route::delete('deals/{deal}/workers/{student}', [CompanyController::class, 'remove']);
                    Route::post('deals/{deal}/pay', [CompanyController::class, 'pay']);
                    Route::post('deals/{deal}/annul', [CompanyController::class, 'annul']);
                });
                Route::prefix('{order}')->whereUuid('order')->group(function (): void {
                    Route::post('confirm', [SalesController::class, 'confirm']);
                    Route::post('reject', [SalesController::class, 'reject']);
                    Route::post('annul', [SalesController::class, 'annul']);
                });
            });
        });
    }
}
