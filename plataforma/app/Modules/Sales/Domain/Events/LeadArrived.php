<?php

declare(strict_types=1);

namespace App\Modules\Sales\Domain\Events;

/** Alguien dejó sus datos en la página de cursos de la institución. */
final readonly class LeadArrived
{
    public function __construct(public string $leadId, public string $name, public ?string $interest) {}
}
