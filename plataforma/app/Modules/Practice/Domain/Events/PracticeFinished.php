<?php

declare(strict_types=1);

namespace App\Modules\Practice\Domain\Events;

/** Un alumno respondió todas las preguntas de una práctica de un tema, en un nivel. */
final readonly class PracticeFinished
{
    public function __construct(public string $studentId, public string $topicId, public int $level) {}
}
