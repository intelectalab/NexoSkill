<?php

declare(strict_types=1);

namespace App\Modules\Sales\Domain\Events;

/** Una mensualidad vence pronto, vence hoy, ya venció o se pagó. */
final readonly class MonthlyMoved
{
    /**
     * @param  list<string>  $to  quien paga: la familia, o el estudiante
     * @param  string  $name  cómo lo llama la institución, con su mes: «Pensión de enero»
     * @param  string|null  $child  de quién es, si paga su familia
     * @param  string  $dueOn  AAAA-MM-DD
     * @param  'SOON'|'TODAY'|'LATE'|'PAID'  $what
     * @param  string|null  $stops  desde qué día queda en pausa el acceso, AAAA-MM-DD
     */
    public function __construct(public string $chargeId, public array $to, public string $name, public ?string $child, public string $amount, public string $dueOn, public string $what, public ?string $stops = null) {}
}
