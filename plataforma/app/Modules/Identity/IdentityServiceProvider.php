<?php

declare(strict_types=1);

namespace App\Modules\Identity;

use App\Modules\Identity\Application\AccessMail;
use App\Modules\Identity\Application\AddOutsideStudent;
use App\Modules\Identity\Application\Contracts\AccountOpener;
use App\Modules\Identity\Application\Contracts\AdministratorInviter;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\Guardianship;
use App\Modules\Identity\Application\Contracts\OnBehalfOf;
use App\Modules\Identity\Application\Contracts\OutsideStudents;
use App\Modules\Identity\Application\Contracts\OwnFields;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Identity\Application\Contracts\StudentIntake;
use App\Modules\Identity\Application\Families;
use App\Modules\Identity\Application\ForgetGuests;
use App\Modules\Identity\Application\ForgetVisits;
use App\Modules\Identity\Application\ImportStudents;
use App\Modules\Identity\Application\InviteAdministrator;
use App\Modules\Identity\Application\KeepOwnFields;
use App\Modules\Identity\Application\OpenFirstAccount;
use App\Modules\Identity\Application\RequestPerson;
use App\Modules\Identity\Http\AuditController;
use App\Modules\Identity\Http\Authenticate;
use App\Modules\Identity\Http\ClassroomController;
use App\Modules\Identity\Http\GoogleReturnController;
use App\Modules\Identity\Http\GuestController;
use App\Modules\Identity\Http\GuestLinkController;
use App\Modules\Identity\Http\InstitutionSession;
use App\Modules\Identity\Http\KidDeviceController;
use App\Modules\Identity\Http\MoodleEntryController;
use App\Modules\Identity\Http\OwnFieldController;
use App\Modules\Identity\Http\PeopleController;
use App\Modules\Identity\Http\PersonalAccount;
use App\Modules\Identity\Http\RequirePermission;
use App\Modules\Identity\Http\RoleController;
use App\Modules\Identity\Http\RunAsPerson;
use App\Modules\Identity\Http\SessionController;
use App\Modules\Identity\Http\SignedInPerson;
use App\Modules\Identity\Infrastructure\AuditLog;
use App\Modules\Identity\Infrastructure\StudentQueries;
use App\Shared\Outbox\DeliverOutbox;
use App\Shared\Outbox\OutboxHandler;
use App\Shared\Tenancy\ResolveInstitution;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

final class IdentityServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(OwnFields::class, KeepOwnFields::class);
        $this->app->bind(AccountOpener::class, OpenFirstAccount::class);
        $this->app->bind(AdministratorInviter::class, InviteAdministrator::class);
        $this->app->bind(AuditTrail::class, AuditLog::class);
        $this->app->bind(Guardianship::class, Families::class);
        $this->app->bind(StudentDirectory::class, StudentQueries::class);
        $this->app->bind(StudentIntake::class, ImportStudents::class);
        $this->app->bind(CurrentPerson::class, RequestPerson::class);
        $this->app->bind(OutsideStudents::class, AddOutsideStudent::class);
        $this->app->bind(OnBehalfOf::class, RunAsPerson::class);
        $this->app->tag(AccessMail::class, OutboxHandler::TAG);

        $this->callAfterResolving(Schedule::class, function (Schedule $schedule): void {
            $schedule->job(new DeliverOutbox)->everyMinute();
            $schedule->job(new ForgetVisits)->dailyAt('03:45');
            $schedule->job(new ForgetGuests)->dailyAt('04:15');
        });
    }

    public function boot(): void
    {
        $this->app->make(Kernel::class)->prependToMiddlewarePriority(InstitutionSession::class);
        // La sesión depende de la institución: primero se sabe cuál es
        $this->app->make(Kernel::class)->prependToMiddlewarePriority(ResolveInstitution::class);

        // Para que otros módulos protejan sus rutas sin conocer las clases de este:
        // ->middleware(['institution', 'person:COORDINATOR'])
        // Por persona, no por dirección: un salón entero sale a Internet por la misma
        RateLimiter::for('uploads', fn (Request $request): Limit => Limit::perMinute(60)->by('uploads|'.(is_string($person = $request->session()->get(SignedInPerson::KEY.'.id')) ? $person : $request->session()->getId())));
        // Quien ya entró tiene su propia cuenta. Por dirección solo se cuenta a quien todavía no entra.
        RateLimiter::for('institution', function (Request $request): Limit {
            $person = $request->session()->get(SignedInPerson::KEY.'.id');

            return is_string($person) ? Limit::perMinute(300)->by("person|$person") : Limit::perMinute(3000)->by('visitor|'.$request->ip());
        });
        Route::middlewareGroup('institution', ['throttle:institution', ResolveInstitution::class, InstitutionSession::class, 'web']);
        Route::aliasMiddleware('person', Authenticate::class);
        Route::aliasMiddleware('personal', PersonalAccount::class);
        Route::aliasMiddleware('may', RequirePermission::class);

        // Google vuelve siempre a la misma dirección, la del dominio principal
        Route::domain(config()->string('tenancy.domain'))->middleware('throttle:600,1')->group(function (): void {
            Route::get('api/v1/google/callback', GoogleReturnController::class);
            Route::get('api/v1/microsoft/callback', GoogleReturnController::class);
        });

        Route::prefix('api/v1')->middleware('institution')->group(function (): void {
            Route::get('session', [SessionController::class, 'show']);
            Route::post('session', [SessionController::class, 'store']);
            Route::post('session/code', [SessionController::class, 'confirm']);
            Route::put('session/role', [SessionController::class, 'turn']);
            Route::delete('session', [SessionController::class, 'destroy']);
            Route::get('session/classroom', [SessionController::class, 'classroom']);
            Route::post('session/classroom', [SessionController::class, 'enterClassroom']);
            Route::post('session/drawing', [SessionController::class, 'touchDrawing']);
            Route::post('session/card', [SessionController::class, 'showCard'])->middleware('throttle:120,1');
            Route::middleware(Authenticate::class.':PARENT')->post('session/child', [SessionController::class, 'enterChild']);
            Route::middleware(Authenticate::class.':PARENT')->prefix('family/{student}/devices')->whereUuid('student')->group(function (): void {
                Route::get('/', [KidDeviceController::class, 'ofChild']);
                Route::delete('{device}', [KidDeviceController::class, 'forget'])->whereUuid('device');
            });
            Route::get('session/device', [KidDeviceController::class, 'show']);
            Route::post('session/device', [KidDeviceController::class, 'store'])->middleware('throttle:60,1');
            Route::post('session/device/enter', [KidDeviceController::class, 'enter']);
            Route::delete('session/device', [KidDeviceController::class, 'destroy']);
            Route::post('signup', [SessionController::class, 'signUp']);
            Route::post('session/google', [SessionController::class, 'google']);
            Route::post('session/google/enter', [SessionController::class, 'enterWithGoogle']);
            Route::post('session/microsoft', [SessionController::class, 'microsoft']);
            Route::post('session/microsoft/enter', [SessionController::class, 'enterWithMicrosoft']);
            Route::post('session/visit', [SessionController::class, 'enterVisit']);
            Route::post('session/moodle', MoodleEntryController::class)->middleware('throttle:600,1');
            Route::post('session/guest/look', [GuestController::class, 'look']);
            Route::post('session/guest', [GuestController::class, 'enter']);
            Route::post('session/guest/back', [GuestController::class, 'back']);
            Route::post('session/guest/code', [GuestController::class, 'enterWithCode']);
            Route::post('session/link', [SessionController::class, 'enterWithLink']);
            Route::post('password/forgot', [SessionController::class, 'forgot']);
            Route::post('password/link', [SessionController::class, 'checkLink']);
            Route::post('password', [SessionController::class, 'choosePassword']);

            Route::middleware(Authenticate::class.':STUDENT,TEACHER,COORDINATOR,PARENT')->get('me/own-fields', [OwnFieldController::class, 'mine']);
            Route::middleware(Authenticate::class)->get('me/places', [SessionController::class, 'places']);
            Route::middleware(Authenticate::class.':STUDENT,TEACHER,COORDINATOR,PARENT')->put('me/password', [SessionController::class, 'changePassword']);

            Route::middleware(Authenticate::class.':TEACHER,COORDINATOR')->prefix('classrooms')->group(function (): void {
                Route::get('/', [ClassroomController::class, 'index']);
                Route::prefix('{classroom}')->whereUuid('classroom')->group(function (): void {
                    Route::get('/', [ClassroomController::class, 'show']);
                    Route::put('drawings', [ClassroomController::class, 'draw'])->middleware('may:attendance.take');
                    Route::get('cards', [ClassroomController::class, 'cards'])->middleware('may:attendance.take');
                    Route::post('cards/{student}', [ClassroomController::class, 'newCard'])->whereUuid('student')->middleware('may:attendance.take');
                    Route::post('secrets/{student}', [ClassroomController::class, 'newSecret'])->whereUuid('student')->middleware('may:attendance.take');
                    Route::post('devices/{student}', [ClassroomController::class, 'invite'])->whereUuid('student')->middleware('may:attendance.take');
                    Route::delete('devices/{student}', [ClassroomController::class, 'forgetDevices'])->whereUuid('student')->middleware('may:attendance.take');
                    Route::post('door', [ClassroomController::class, 'open'])->middleware('may:attendance.take');
                    Route::delete('door', [ClassroomController::class, 'close'])->middleware('may:attendance.take');
                });
            });

            Route::middleware([Authenticate::class.':TEACHER', PersonalAccount::class])->prefix('guest-links')->group(function (): void {
                Route::get('/', [GuestLinkController::class, 'index']);
                Route::post('/', [GuestLinkController::class, 'store']);
                Route::prefix('{link}')->whereUuid('link')->group(function (): void {
                    Route::get('/', [GuestLinkController::class, 'show']);
                    Route::post('close', [GuestLinkController::class, 'close']);
                    Route::post('guests/{guest}/code', [GuestLinkController::class, 'code'])->whereUuid('guest');
                });
            });

            Route::middleware(Authenticate::class.':COORDINATOR')->group(function (): void {
                Route::middleware('may:audit.view')->get('audit', AuditController::class);
                Route::middleware('may:roles.manage')->group(function (): void {
                    Route::put('people/{person}/role', [PeopleController::class, 'changeRole'])->whereUuid('person');
                    Route::post('people/{person}/roles', [PeopleController::class, 'giveRole'])->whereUuid('person');
                    Route::delete('people/{person}/roles/{role}', [PeopleController::class, 'takeRole'])->whereUuid('person');
                    Route::get('roles', [RoleController::class, 'index']);
                    Route::post('roles', [RoleController::class, 'store']);
                    Route::put('roles/{role}', [RoleController::class, 'update'])->whereUuid('role');
                    Route::delete('roles/{role}', [RoleController::class, 'destroy'])->whereUuid('role');
                });
            });

            foreach (['people', 'leads'] as $about) {
                Route::get("own-fields/$about", [OwnFieldController::class, 'index'])->defaults('about', $about)->middleware(Authenticate::class.':TEACHER,COORDINATOR');
                Route::put("own-fields/$about", [OwnFieldController::class, 'save'])->defaults('about', $about)->middleware([Authenticate::class.':COORDINATOR', 'may:institution.manage']);
            }
            Route::put('people-rules', [OwnFieldController::class, 'rules'])->middleware([Authenticate::class.':COORDINATOR', 'may:institution.manage']);

            Route::middleware([Authenticate::class.':COORDINATOR', 'may:people.manage'])->prefix('people')->group(function (): void {
                Route::get('/', [PeopleController::class, 'index']);
                Route::post('/', [PeopleController::class, 'store']);
                Route::post('import', [PeopleController::class, 'import'])->middleware('throttle:uploads');
                Route::get('import/template', [PeopleController::class, 'template']);
                Route::post('import/staff', [PeopleController::class, 'importStaff'])->middleware('throttle:uploads');
                Route::get('import/staff/template', [PeopleController::class, 'staffTemplate']);

                Route::prefix('{person}')->whereUuid('person')->group(function (): void {
                    Route::put('/', [PeopleController::class, 'update']);
                    Route::get('courses', [PeopleController::class, 'courses']);
                    Route::post('suspend', [PeopleController::class, 'suspend']);
                    Route::post('reactivate', [PeopleController::class, 'reactivate']);
                    Route::post('access', [PeopleController::class, 'renewAccess']);
                    Route::delete('phone', [PeopleController::class, 'forgetPhone']);
                    Route::post('children', [PeopleController::class, 'addChild'])->middleware('plan:FAMILIES');
                    Route::post('children/{student}/confirm', [PeopleController::class, 'confirmChild'])->whereUuid('student');
                    Route::delete('children/{student}', [PeopleController::class, 'removeChild'])->whereUuid('student');
                    Route::put('authorization', [PeopleController::class, 'authorizeMinor']);
                    Route::delete('authorization', [PeopleController::class, 'withdrawAuthorization']);
                });
            });
        });
    }
}
