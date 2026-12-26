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
     * @return list<array{id: string, title: string, day: string}>
     */
    public function due(string $from, string $until): array;
}
