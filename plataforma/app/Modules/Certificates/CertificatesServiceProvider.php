<?php

declare(strict_types=1);

namespace App\Modules\Certificates;

use App\Modules\Agenda\Domain\Events\AttendanceChanged;
use App\Modules\Agenda\Domain\Events\AttendanceClosed;
use App\Modules\Assessment\Domain\Events\GradeChanged;
use App\Modules\Certificates\Application\CarryCertificates;
use App\Modules\Certificates\Application\Contracts\CertificateParcels;
use App\Modules\Certificates\Application\Contracts\IssuedCertificates;
use App\Modules\Certificates\Application\CopySettings;
use App\Modules\Certificates\Application\GiveOnDate;
use App\Modules\Certificates\Application\IssuedLookup;
use App\Modules\Certificates\Application\Layouts;
use App\Modules\Certificates\Application\WhenSomethingChanges;
use App\Modules\Certificates\Http\CertificateController;
use App\Modules\Certificates\Http\TemplateController;
use App\Modules\Courses\Domain\Events\CourseCopied;
use App\Modules\Courses\Domain\Events\CoursePublished;
use App\Modules\Courses\Domain\Events\WorkFinished;
use App\Modules\Questions\Application\Contracts\ImageUse;
use App\Modules\Questions\Domain\Events\AnswersGraded;
use App\Modules\Sales\Domain\Events\PaymentsCompleted;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** El certificado de un curso terminado y la página que lo comprueba. */
final class CertificatesServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(IssuedCertificates::class, IssuedLookup::class);
        $this->app->bind(CertificateParcels::class, CarryCertificates::class);
        $this->app->tag([Layouts::class], ImageUse::TAG);
    }

    public function boot(): void
    {
        foreach ([WorkFinished::class, GradeChanged::class, AnswersGraded::class, CoursePublished::class, PaymentsCompleted::class, AttendanceChanged::class, AttendanceClosed::class] as $event) {
            Event::listen($event, [WhenSomethingChanges::class, 'handle']);
        }

        $this->callAfterResolving(Schedule::class, fn (Schedule $schedule) => $schedule->job(new GiveOnDate)->hourly());
        Event::listen(CourseCopied::class, [CopySettings::class, 'handle']);

        // Con nombre propio: un «throttle:60,1» sumaría en la misma cuenta que el resto de peticiones del colegio
        RateLimiter::for('certificates', fn (Request $request): Limit => Limit::perMinute(60)->by('certificates|'.$request->ip()));

        Route::prefix('api/v1')->middleware('institution')->group(function (): void {
            // Sin cuenta. El límite es por dirección: alcanza para comprobar y no para adivinar códigos
            Route::get('certificates/{code}', [CertificateController::class, 'verify'])->where('code', '[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}')->middleware('throttle:certificates');
            Route::get('certificates/{code}/pictures/{picture}', [CertificateController::class, 'picture'])->where('code', '[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}')->whereUuid('picture')->middleware('throttle:certificates');
            Route::middleware('person:STUDENT,TEACHER,COORDINATOR')->get('learn/certificates', [CertificateController::class, 'mine']);
            Route::middleware(['person:COORDINATOR', 'may:certificates.manage'])->group(function (): void {
                Route::get('certificate-templates', [TemplateController::class, 'index']);
                Route::post('certificate-templates', [TemplateController::class, 'save'])->middleware('plan:CERTIFICATES');
                Route::put('certificate-templates/{template}', [TemplateController::class, 'save'])->whereUuid('template');
                Route::delete('certificate-templates/{template}', [TemplateController::class, 'destroy'])->whereUuid('template');
                Route::get('issued-certificates', [CertificateController::class, 'issued']);
            });
            Route::middleware('person:TEACHER,COORDINATOR')->group(function (): void {
                Route::get('courses/{course}/certificates', [CertificateController::class, 'index'])->whereUuid('course');
                Route::prefix('courses/{course}')->whereUuid(['course', 'setting', 'template'])->middleware('may:certificates.manage')->group(function (): void {
                    Route::post('certificates', [CertificateController::class, 'configure'])->middleware('plan:CERTIFICATES');
                    // Sin decir cuál: el primero, que casi siempre es el único
                    Route::put('certificates', [CertificateController::class, 'configureFirst'])->middleware('plan:CERTIFICATES');
                    Route::put('certificates/{setting}', [CertificateController::class, 'configure'])->middleware('plan:CERTIFICATES');
                    Route::put('certificates/{setting}/first', [CertificateController::class, 'putFirst']);
                    Route::post('certificates/{setting}/give', [CertificateController::class, 'give'])->middleware('plan:CERTIFICATES');
                    Route::delete('certificates/{setting}', [CertificateController::class, 'drop']);
                    Route::post('certificate-templates', [TemplateController::class, 'saveOwn'])->middleware(['may:courses.edit', 'plan:CERTIFICATES']);
                    Route::put('certificate-templates/{template}', [TemplateController::class, 'saveOwn'])->middleware('may:courses.edit');
                    Route::delete('certificate-templates/{template}', [TemplateController::class, 'destroyOwn'])->middleware('may:courses.edit');
                });
                Route::post('issued-certificates/{certificate}/revoke', [CertificateController::class, 'revoke'])->whereUuid('certificate')->middleware('may:certificates.manage');
                Route::post('issued-certificates/{certificate}/reissue', [CertificateController::class, 'reissue'])->whereUuid('certificate')->middleware('may:certificates.manage');
            });
        });
    }
}
