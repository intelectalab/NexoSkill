<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Modules\Assessment\Domain\Events\GradeChanged;
use App\Modules\Certificates\Domain\Events\CertificateIssued;
use App\Modules\Certificates\Domain\Events\CertificateRevoked;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\MockExams\Domain\Events\MockPublished;
use App\Modules\Questions\Domain\Events\AnswersGraded;
use App\Modules\Rewards\Domain\Events\BadgeEarned;
use Illuminate\Support\Str;

/** Lo que le pasa a un alumno y vale la pena que sepa. El correo no lleva la nota: se ve al entrar. */
final readonly class WhenToNotify
{
    public function __construct(private Notifier $notifier, private CourseDirectory $courses, private StudentDirectory $people) {}

    public function graded(GradeChanged|AnswersGraded $event): void
    {
        $title = $this->courses->items([$event->itemId])[$event->itemId]['title'] ?? 'tu actividad';
        [$subject, $body] = match ($event instanceof GradeChanged ? $event->how : 'GRADED') {
            'RETURNED' => ["Tienes algo que corregir en «{$title}»", 'Tu docente te devolvió la tarea con un comentario. Corrígela y envíala de nuevo.'],
            'CHANGED' => ["Tu nota de «{$title}» cambió", 'Tu docente la cambió. Mírala en la actividad.'],
            default => ["Ya tienes nota en «{$title}»", 'Tu docente la calificó. Mira tu nota y su comentario.'],
        };
        $this->notifier->send([$event->studentId], 'GRADE', $subject, $body, "/cursos/{$event->courseId}/{$event->itemId}", 'grade:'.Str::uuid());
    }

    public function certificate(CertificateIssued|CertificateRevoked $event): void
    {
        $event instanceof CertificateIssued
            ? $this->notifier->send([$event->studentId], 'CERTIFICATE', "Terminaste «{$event->courseTitle}»", 'Tu certificado ya está listo. Puedes verlo y descargarlo.', "/certificado/{$event->code}", "certificate:{$event->code}")
            : $this->notifier->send([$event->studentId], 'CERTIFICATE', "Se anuló tu certificado de «{$event->courseTitle}»", "Motivo: {$event->reason}", '/certificados', "revoked:{$event->code}");
    }

    public function badge(BadgeEarned $event): void
    {
        $this->notifier->send([$event->studentId], 'BADGE', "Ganaste la insignia «{$event->name}»", 'Mírala junto con las demás en tus insignias.', '/retos/insignias', "badge:{$event->badgeId}", email: false);
    }

    /** Ocultarlo y publicarlo otra vez no avisa de nuevo. */
    public function mock(MockPublished $event): void
    {
        $this->notifier->send($event->courseId === null ? $this->people->withRole('STUDENT') : $this->courses->students($event->courseId), 'MOCK', "Nuevo simulacro: «{$event->title}»",
            $event->open ? 'Ya lo puedes rendir.' : 'Mira cuándo empieza y qué áreas trae.', '/simulacros', "mock:{$event->mockId}", email: false);
    }
}
