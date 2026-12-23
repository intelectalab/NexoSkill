<?php

declare(strict_types=1);

namespace App\Modules\Support\Domain\Events;

/** Alguien de la institución espera respuesta de la administración. No se repite mientras siga esperando. */
final readonly class QuestionAsked
{
    public function __construct(public string $ticketId, public string $subject, public string $from) {}
}
