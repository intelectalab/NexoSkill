<?php

declare(strict_types=1);

namespace App\Modules\Practice\Domain\Events;

/** Una pregunta que había fallado salió de su cuaderno de errores. */
final readonly class ErrorCorrected
{
    public function __construct(public string $studentId, public string $questionId) {}
}
