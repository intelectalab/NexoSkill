<?php

declare(strict_types=1);

namespace App\Modules\Notices;

use App\Modules\Assessment\Domain\Events\GradeChanged;
use App\Modules\Certificates\Domain\Events\CertificateIssued;
use App\Modules\Certificates\Domain\Events\CertificateRevoked;
use App\Modules\Identity\Domain\Events\GuardianConfirmed;
use App\Modules\MockExams\Domain\Events\MockPublished;
use App\Modules\Notices\Application\NoticeMail;
use App\Modules\Notices\Application\WhenToNotify;
use App\Modules\Notices\Http\NoticeController;
use App\Modules\Questions\Domain\Events\AnswersGraded;
use App\Modules\Rewards\Domain\Events\BadgeEarned;
use App\Shared\Outbox\OutboxHandler;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** Anuncios y avisos, dentro de la plataforma y por correo. */
final class NoticesServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->tag(NoticeMail::class, OutboxHandler::TAG);
    }

    public function boot(): void
    {
        Event::listen([GradeChanged::class, AnswersGraded::class], [WhenToNotify::class, 'graded']);
        Event::listen([CertificateIssued::class, CertificateRevoked::class], [WhenToNotify::class, 'certificate']);
        Event::listen(BadgeEarned::class, [WhenToNotify::class, 'badge']);
        Event::listen(MockPublished::class, [WhenToNotify::class, 'mock']);
        Event::listen(GuardianConfirmed::class, [WhenToNotify::class, 'guardian']);

        RateLimiter::for('announcements', fn (Request $request): Limit => Limit::perMinute(10)->by('announcements|'.$request->session()->getId()));

        Route::prefix('api/v1')->middleware(['institution', 'person:STUDENT,TEACHER,COORDINATOR,PARENT'])->group(function (): void {
            Route::get('notices', [NoticeController::class, 'inbox']);
            Route::post('notices/read', [NoticeController::class, 'read']);
            Route::get('me/notices', [NoticeController::class, 'preferences']);
            Route::put('me/notices', [NoticeController::class, 'prefer']);
            Route::get('announcements', [NoticeController::class, 'announcements']);
            Route::middleware('person:TEACHER,COORDINATOR')->group(function (): void {
                Route::post('announcements', [NoticeController::class, 'announce'])->middleware('throttle:announcements');
                Route::delete('announcements/{announcement}', [NoticeController::class, 'remove'])->whereUuid('announcement');
            });
        });
    }
}
