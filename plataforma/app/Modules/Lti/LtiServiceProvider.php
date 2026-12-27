<?php

declare(strict_types=1);

namespace App\Modules\Lti;

use App\Modules\Assessment\Domain\Events\GradeChanged;
use App\Modules\Courses\Domain\Events\WorkFinished;
use App\Modules\Lti\Application\Arrivals;
use App\Modules\Lti\Application\Contracts\ExternalItems;
use App\Modules\Lti\Application\Contracts\MoodleDoor;
use App\Modules\Lti\Application\ItemTools;
use App\Modules\Lti\Application\RetryScores;
use App\Modules\Lti\Application\WhenGradesChange;
use App\Modules\Lti\Http\LaunchController;
use App\Modules\Lti\Http\MoodleController;
use App\Modules\Lti\Http\PluginController;
use App\Modules\Lti\Http\ServiceController;
use App\Modules\Lti\Http\ToolController;
use App\Modules\Questions\Domain\Events\AnswersGraded;
use App\Shared\Tenancy\ResolveInstitution;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** Conexión con otras plataformas por LTI 1.3. */
final class LtiServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(MoodleDoor::class, Arrivals::class);
        $this->app->bind(ExternalItems::class, ItemTools::class);
    }

    public function boot(): void
    {
        $this->callAfterResolving(Schedule::class, fn (Schedule $schedule) => $schedule->job(new RetryScores)->everyMinute()->withoutOverlapping(5));
        foreach ([WorkFinished::class, GradeChanged::class, AnswersGraded::class] as $event) {
            Event::listen($event, WhenGradesChange::class);
        }
        // Un salón entero sale a internet por la misma dirección
        RateLimiter::for('lti', fn (Request $request): Limit => Limit::perMinute(1200)->by("lti|{$request->ip()}"));

        // Un cuestionario de Moodle califica a todo un salón desde una sola dirección, y sus alumnos salen por otra
        RateLimiter::for('qtype', fn (Request $request): Limit => Limit::perMinute(6000)->by("qtype|{$request->ip()}"));

        // Sin sesión: lo que pide el plugin de Moodle va firmado, y lo que pide su marco lleva un permiso corto
        Route::prefix('api/v1/qtype')->middleware(['throttle:qtype', ResolveInstitution::class])->group(function (): void {
            Route::post('v1/ping', [PluginController::class, 'ping']);
            Route::post('v1/question', [PluginController::class, 'question']);
            Route::post('v1/grade', [PluginController::class, 'grade']);
            Route::get('page', [PluginController::class, 'page']);
            Route::post('frame', [PluginController::class, 'show']);
            Route::post('frame/review', [PluginController::class, 'review']);
            Route::get('files/{file}', [PluginController::class, 'file'])->whereUuid('file')->middleware('signed:relative')->name('qtype.file');
        });

        // Sin sesión: Moodle las llama desde otro sitio, y abrir aquí una sesión nueva cerraría la que la persona ya tiene
        Route::prefix('api/v1/lti')->middleware(['throttle:lti', ResolveInstitution::class])->group(function (): void {
            Route::get('keys', [LaunchController::class, 'keys']);
            Route::get('register', [LaunchController::class, 'register'])->middleware('throttle:20,1');
            Route::match(['GET', 'POST'], 'login', [LaunchController::class, 'login']);
            Route::post('launch', [LaunchController::class, 'launch']);
            // Lo que piden las herramientas externas
            Route::match(['GET', 'POST'], 'authorize', [ServiceController::class, 'authorize']);
            Route::post('token', [ServiceController::class, 'token']);
            Route::get('items/{item}/lineitem', [ServiceController::class, 'line'])->whereUuid('item');
            Route::post('items/{item}/lineitem/scores', [ServiceController::class, 'score'])->whereUuid('item');
            Route::get('choice/{wait}', [LaunchController::class, 'answer'])->where('wait', '[A-Za-z0-9]{48}');
        });

        Route::prefix('api/v1')->middleware('institution')->group(function (): void {
            Route::middleware(['person:COORDINATOR', 'may:institution.manage'])->prefix('moodle')->whereUuid('platform')->group(function (): void {
                Route::get('/', [MoodleController::class, 'index']);
                Route::post('link', [MoodleController::class, 'invite'])->middleware(['plan:MOODLE', 'throttle:20,1']);
                Route::get('plugins/file', [PluginController::class, 'plugin']);
                Route::get('plugins', [PluginController::class, 'index']);
                Route::post('plugins', [PluginController::class, 'store'])->middleware(['plan:MOODLE', 'throttle:20,1']);
                Route::put('plugins/{plugin}', [PluginController::class, 'update'])->whereUuid('plugin');
                Route::put('{platform}', [MoodleController::class, 'update']);
                Route::get('{platform}/scores', [MoodleController::class, 'scores']);
                Route::post('{platform}/scores', [MoodleController::class, 'again'])->middleware('throttle:10,1');
            });
            Route::middleware(['person:COORDINATOR', 'may:institution.manage'])->prefix('tools')->whereUuid('tool')->group(function (): void {
                Route::get('/', [ToolController::class, 'index']);
                Route::post('/', [ToolController::class, 'store'])->middleware('throttle:20,1');
                Route::put('{tool}', [ToolController::class, 'update']);
            });
            Route::middleware('person:TEACHER,COORDINATOR')->whereUuid(['course', 'item'])->group(function (): void {
                Route::get('tool-choices', [ToolController::class, 'choices']);
                Route::post('courses/{course}/items/{item}/tool', [ToolController::class, 'look'])->middleware('throttle:60,1');
                Route::get('courses/{course}/items/{item}/tool/results', [ToolController::class, 'results']);
            });
            Route::middleware('person:STUDENT')->prefix('learn/courses/{course}/items/{item}/tool')->whereUuid(['course', 'item'])->group(function (): void {
                Route::get('/', [ToolController::class, 'show']);
                Route::post('/', [ToolController::class, 'open'])->middleware('throttle:60,1');
            });
            Route::middleware(['person:TEACHER,COORDINATOR', 'may:courses.edit', 'plan:MOODLE', 'throttle:60,1'])->group(function (): void {
                Route::post('moodle-choice/look', [MoodleController::class, 'options']);
                Route::post('moodle-choice', [MoodleController::class, 'choose']);
            });
        });
    }
}
