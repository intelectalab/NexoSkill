<?php

declare(strict_types=1);

namespace App\Modules\Billing\Application\Contracts;

use App\Modules\Billing\Domain\PlanLimit;

/** Lo que permite el plan de la institución. Las claves están en Domain\PlanKeys. Sin suscripción no hay límites. */
interface Plan
{
    /** El plan incluye esta función. */
    public function allows(string $key): bool;

    /** Todavía caben tantos más. Dentro de una transacción, guarda el lugar hasta que termine. */
    public function fits(string $key, int $add = 1): bool;

    /** Cuántos más caben; null es sin límite. */
    public function left(string $key): ?int;

    /** Por qué no, para decirlo antes de que alguien lo intente. Null: el plan la incluye. */
    public function refusal(string $key): ?string;

    /**
     * Sigue solo si el plan incluye esta función.
     *
     * @throws PlanLimit
     */
    public function demand(string $key): void;
}
