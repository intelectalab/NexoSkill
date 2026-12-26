<?php

declare(strict_types=1);

namespace App\Modules\Support\Domain\Events;

/** Un ticket de la institución espera a quien atiende. */
final readonly class TicketNeedsStaff
{
    /**
     * @param  list<string>  $to  vacía: todos los que atienden
     * @param  'NEW'|'REPLY'|'ASSIGNED'|'MENTION'|'WARN'|'LATE'|'VERY_LATE'  $why
     */
    public function __construct(public string $ticketId, public string $code, public string $subject, public array $to, public string $why, public string $from) {}
}
