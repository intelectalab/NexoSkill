<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application\Contracts;

interface PastSales
{
    /** Ya hay algo vendido, cobrado o por cobrar: su moneda no se puede cambiar sin falsear lo que pasó. */
    public function hasSold(): bool;
}
