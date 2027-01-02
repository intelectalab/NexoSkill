<?php

declare(strict_types=1);

namespace App\Modules\Notices;

use App\Modules\Agenda\Domain\Events\AttendanceClosed;
use App\Modules\Agenda\Domain\Events\ExcuseDecided;
use App\Modules\Agenda\Domain\Events\ExcuseSent;
use App\Modules\Agenda\Domain\Events\ReminderCame;
use App\Modules\Agenda\Domain\Events\StudentArrived;
use App\Modules\Ai\Domain\Events\CourseWritten;
use App\Modules\Ai\Domain\Events\CreditNews;
use App\Modules\Ai\Domain\Events\StudentAtRisk;
use App\Modules\Assessment\Domain\Events\DeadlineExtended;
use App\Modules\Assessment\Domain\Events\GradeChanged;
use App\Modules\Assessment\Domain\Events\MissingWritten;
use App\Modules\Billing\Domain\Events\PlanNews;
use App\Modules\Certificates\Domain\Events\CertificateIssued;
use App\Modules\Certificates\Domain\Events\CertificateRevoked;
use App\Modules\Courses\Domain\Events\ItemMoved;
use App\Modules\Courses\Domain\Events\MaterialShared;
use App\Modules\Courses\Domain\Events\SeatOffered;
use App\Modules\Courses\Domain\Events\StudentsEnrolled;
use App\Modules\Identity\Domain\Events\GuardianConfirmed;
use App\Modules\Kinder\Domain\Events\DaySent;
use App\Modules\Messages\Domain\Events\MessageSent;
use App\Modules\MockExams\Domain\Events\MockMoved;
use App\Modules\MockExams\Domain\Events\MockPublished;
use App\Modules\Notices\Application\AttendanceNews;
use App\Modules\Notices\Application\AutomaticMails;
use App\Modules\Notices\Application\Contracts\AttendanceRules;
use App\Modules\Notices\Application\Contracts\MailTexts;
use App\Modules\Notices\Application\NoticeMail;
use App\Modules\Notices\Application\RemindDeadlines;
use App\Modules\Notices\Application\RemindStudents;
use App\Modules\Notices\Application\SampleMail;
use App\Modules\Notices\Application\WhenToNotify;
use App\Modules\Notices\Http\AttendanceNewsController;
use App\Modules\Notices\Http\AutomaticMailController;
use App\Modules\Notices\Http\NoticeController;
use App\Modules\Notices\Http\PopupController;
use App\Modules\Notices\Http\ReminderController;
use App\Modules\Questions\Domain\Events\AnswersGraded;
use App\Modules\Questions\Domain\Events\ExamExcepted;
use App\Modules\Questions\Domain\Events\FilesRead;
use App\Modules\Questions\Domain\Events\LinksDown;
use App\Modules\Reports\Domain\Events\StudentReminded;
use App\Modules\Rewards\Domain\Events\BadgeEarned;
use App\Modules\Sales\Domain\Events\InstallmentDue;
use App\Modules\Sales\Domain\Events\LeadArrived;
use App\Modules\Sales\Domain\Events\LeadNeedsStaff;
use App\Modules\Sales\Domain\Events\MonthlyMoved;
use App\Modules\Sales\Domain\Events\OrderMoved;
use App\Modules\Sales\Domain\Events\PlanEnded;
use App\Modules\Support\Domain\Events\ComplaintFiled;
use App\Modules\Support\Domain\Events\QuestionAnswered;
use App\Modules\Support\Domain\Events\TicketNeedsStaff;
use App\Modules\Teachers\Domain\Events\PresentationAnswered;
use App\Modules\Teachers\Domain\Events\TransferMoved;
use App\Modules\Training\Domain\Events\AreaBehind;
use App\Modules\Training\Domain\Events\CourseAssigned;
use App\Modules\Training\Domain\Events\TrainingDue;
use App\Shared\Outbox\OutboxHandler;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Console\Scheduling\Schedule;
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
        $this->app->bind(MailTexts::class, AutomaticMails::class);
        $this->app->bind(AttendanceRules::class, AttendanceNews::class);
        $this->callAfterResolving(Schedule::class, fn (Schedule $schedule) => $schedule->job(new RemindStudents)->dailyAt('08:30')->timezone('America/Lima'));
        $this->callAfterResolving(Schedule::class, fn (Schedule $schedule) => $schedule->job(new RemindDeadlines)->everyFifteenMinutes());
        $this->app->tag([NoticeMail::class, SampleMail::class], OutboxHandler::TAG);
    }

    public function boot(): void
    {
        Event::listen([GradeChanged::class, AnswersGraded::class], [WhenToNotify::class, 'graded']);
        Event::listen([CertificateIssued::class, CertificateRevoked::class], [WhenToNotify::class, 'certificate']);
        Event::listen(StudentsEnrolled::class, [WhenToNotify::class, 'enrolled']);
        Event::listen(SeatOffered::class, [WhenToNotify::class, 'seat']);
        Event::listen(MaterialShared::class, [WhenToNotify::class, 'material']);
        Event::listen(BadgeEarned::class, [WhenToNotify::class, 'badge']);
        Event::listen(MockPublished::class, [WhenToNotify::class, 'mock']);
        Event::listen([ItemMoved::class, MockMoved::class], [WhenToNotify::class, 'moved']);
        Event::listen(DeadlineExtended::class, [WhenToNotify::class, 'extended']);
        Event::listen(ExamExcepted::class, [WhenToNotify::class, 'excepted']);
        Event::listen(ReminderCame::class, [WhenToNotify::class, 'remind']);
        Event::listen(GuardianConfirmed::class, [WhenToNotify::class, 'guardian']);

        Event::listen(TransferMoved::class, [WhenToNotify::class, 'transfer']);
        Event::listen(PresentationAnswered::class, [WhenToNotify::class, 'presented']);
        Event::listen(PlanNews::class, [WhenToNotify::class, 'plan']);
        Event::listen(CreditNews::class, [WhenToNotify::class, 'credits']);
        Event::listen(StudentAtRisk::class, [WhenToNotify::class, 'risk']);
        Event::listen(CourseWritten::class, [WhenToNotify::class, 'written']);
        Event::listen(FilesRead::class, [WhenToNotify::class, 'filesRead']);
        Event::listen(LinksDown::class, [WhenToNotify::class, 'linksDown']);
        Event::listen(StudentArrived::class, [AttendanceNews::class, 'arrived']);
        Event::listen(AttendanceClosed::class, [AttendanceNews::class, 'closed']);
        Event::listen(ExcuseSent::class, [WhenToNotify::class, 'excuse']);
        Event::listen(ExcuseDecided::class, [WhenToNotify::class, 'excuseDecided']);
        Event::listen(DaySent::class, [WhenToNotify::class, 'day']);
        Event::listen(TicketNeedsStaff::class, [WhenToNotify::class, 'ticket']);
        Event::listen(QuestionAnswered::class, [WhenToNotify::class, 'answered']);
        Event::listen(ComplaintFiled::class, [WhenToNotify::class, 'complaint']);
        Event::listen(InstallmentDue::class, [WhenToNotify::class, 'installment']);
        Event::listen(MonthlyMoved::class, [WhenToNotify::class, 'monthly']);
        Event::listen(LeadArrived::class, [WhenToNotify::class, 'lead']);
        Event::listen(LeadNeedsStaff::class, [WhenToNotify::class, 'leadStaff']);
        Event::listen(PlanEnded::class, [WhenToNotify::class, 'planEnded']);
        Event::listen(OrderMoved::class, [WhenToNotify::class, 'sale']);
        Event::listen(CourseAssigned::class, [WhenToNotify::class, 'assigned']);
        Event::listen(TrainingDue::class, [WhenToNotify::class, 'training']);
        Event::listen(AreaBehind::class, [WhenToNotify::class, 'areaBehind']);
        Event::listen(MissingWritten::class, [WhenToNotify::class, 'missing']);
        Event::listen(StudentReminded::class, [WhenToNotify::class, 'reminded']);
        Event::listen(MessageSent::class, [WhenToNotify::class, 'message']);

        Route::prefix('api/v1/automatic-mails')->middleware(['institution', 'person:COORDINATOR', 'may:institution.manage'])->group(function (): void {
            Route::get('/', [AutomaticMailController::class, 'index']);
            Route::put('{mail}', [AutomaticMailController::class, 'update']);
            Route::put('{mail}/state', [AutomaticMailController::class, 'turn']);
            Route::post('{mail}/preview', [AutomaticMailController::class, 'preview'])->middleware('throttle:120,1');
            Route::post('{mail}/test', [AutomaticMailController::class, 'test'])->middleware('throttle:10,1');
        });

        Route::prefix('api/v1')->middleware('institution')->group(function (): void {
            Route::middleware(['person:COORDINATOR', 'may:institution.manage'])->group(function (): void {
                Route::get('reminders', [ReminderController::class, 'show']);
                Route::put('reminders', [ReminderController::class, 'update']);
                Route::get('attendance-news', [AttendanceNewsController::class, 'show']);
                Route::put('attendance-news', [AttendanceNewsController::class, 'update']);
            });
            Route::middleware(['person:TEACHER,COORDINATOR', 'may:courses.edit'])->group(function (): void {
                Route::get('courses/{course}/reminders', [ReminderController::class, 'course'])->whereUuid('course');
                Route::put('courses/{course}/reminders', [ReminderController::class, 'turn'])->whereUuid('course');
            });
        });

        RateLimiter::for('announcements', fn (Request $request): Limit => Limit::perMinute(10)->by('announcements|'.$request->session()->getId()));

        Route::prefix('api/v1')->middleware('institution')->group(function (): void {
            // Sin cuenta: la página pública y el ingreso
            Route::get('web/popups', [PopupController::class, 'outside']);
            Route::get('web/popups/files/{file}', [PopupController::class, 'file'])->whereUuid('file');
            Route::get('popups/mine', [PopupController::class, 'mine'])->middleware('person:STUDENT,TEACHER,COORDINATOR,PARENT');
            Route::prefix('popups')->middleware(['person:COORDINATOR', 'may:announcements.send'])->group(function (): void {
                Route::get('/', [PopupController::class, 'index']);
                Route::post('/', [PopupController::class, 'store'])->middleware('throttle:announcements');
                Route::put('most', [PopupController::class, 'limit']);
                Route::put('{popup}', [PopupController::class, 'update'])->whereUuid('popup');
                Route::put('{popup}/on', [PopupController::class, 'turn'])->whereUuid('popup');
                Route::delete('{popup}', [PopupController::class, 'remove'])->whereUuid('popup');
            });
        });

        Route::prefix('api/v1')->middleware(['institution', 'person:STUDENT,TEACHER,COORDINATOR,PARENT'])->group(function (): void {
            Route::get('notices', [NoticeController::class, 'inbox']);
            Route::post('notices/read', [NoticeController::class, 'read']);
            Route::get('me/notices', [NoticeController::class, 'preferences']);
            Route::put('me/notices', [NoticeController::class, 'prefer']);
            Route::get('announcements', [NoticeController::class, 'announcements']);
            Route::get('announcements/entering', [NoticeController::class, 'entering']);
            Route::post('announcements/{announcement}/close', [NoticeController::class, 'close'])->whereUuid('announcement');
            Route::post('announcements/{announcement}/ack', [NoticeController::class, 'acknowledge'])->whereUuid('announcement')->middleware('person:STUDENT,TEACHER,PARENT');
            // Bajo learn/courses para que también llegue el niño que entró tocando un dibujo
            Route::get('learn/courses/spoken', [NoticeController::class, 'spoken'])->middleware('person:STUDENT');
            Route::middleware('person:TEACHER,COORDINATOR')->group(function (): void {
                Route::post('announcements', [NoticeController::class, 'announce'])->middleware('throttle:announcements')->middleware('may:announcements.send');
                Route::get('announcements/{announcement}/missing', [NoticeController::class, 'missing'])->whereUuid('announcement');
                Route::post('announcements/{announcement}/remind', [NoticeController::class, 'remind'])->whereUuid('announcement')->middleware('throttle:announcements')->middleware('may:announcements.send');
                Route::delete('announcements/{announcement}', [NoticeController::class, 'remove'])->whereUuid('announcement')->middleware('may:announcements.send');
            });
        });
    }
}
