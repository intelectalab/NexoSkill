<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application\Contracts;

/** Los pagos por vencer, para el calendario de quien hace la petición. Sin montos. */
interface PaymentDates
{
    /**
     * Quien compra ve los suyos; quien puede vender, cuántos vencen cada día; los demás, ninguno.
     *
     * @param  string  $from  un día, como 2026-12-21
     * @param  string  $until  el siguiente al último
     * @param  string|null  $child  lo que le toca pagar a la familia de ese alumno
     * @return list<array{id: string, title: string, day: string, path: string}> path: dónde se paga o se ve
     */
    public function due(string $from, string $until, ?string $child = null): array;
}
