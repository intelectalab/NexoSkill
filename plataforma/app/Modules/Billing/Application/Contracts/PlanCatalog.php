<?php

declare(strict_types=1);

namespace App\Modules\Billing\Application\Contracts;

/** Lo que un plan puede limitar, para quien administra los planes. */
interface PlanCatalog
{
    /** @return list<array{key: string, name: string, kind: 'COUNT'|'AMOUNT'|'FEATURE'}> */
    public function keys(): array;

    /**
     * Los límites de un contrato, con lo que tiene sin nombrarlo por ser anterior a esa clave.
     *
     * @param  array<string, int|null>  $limits
     * @return array<string, int|null>
     */
    public function complete(array $limits): array;

    /**
     * Lo que trae, para quien compara planes: «Hasta 150 alumnos», «Certificados».
     *
     * @param  array<string, int|null>  $limits
     * @return list<string>
     */
    public function lines(array $limits, bool $once = false): array;
}
