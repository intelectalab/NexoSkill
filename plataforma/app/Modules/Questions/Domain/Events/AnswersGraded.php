<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Events;

/** El docente calificó las respuestas abiertas de un intento. */
final readonly class AnswersGraded
{
    public function __construct(public string $courseId, public string $studentId, public string $itemId) {}
}
