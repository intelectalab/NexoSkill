<?php

declare(strict_types=1);

namespace App\Modules\Sales\Domain\Events;

/** A alguien de la administración le asignaron un prospecto o lo mencionaron en una nota. */
final readonly class LeadNeedsStaff
{
    /**
     * @param  list<string>  $to
     * @param  'MENTION'|'ASSIGNED'  $why
     */
    public function __construct(public string $leadId, public string $lead, public array $to, public string $why) {}
}
