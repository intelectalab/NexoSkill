<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Tenancy\Application\Contracts\LocalMoney;

/** Con qué se registra un pago. Yape y Plin solo existen en el Perú; un pago que ya los tiene los conserva. */
final class PayMethods
{
    /** @return list<string> los que se pueden avisar desde lejos; en efectivo o con tarjeta lo registra la institución */
    public static function remote(): array
    {
        return [...(LocalMoney::country() === 'PE' ? ['YAPE', 'PLIN'] : []), 'TRANSFER', 'DEPOSIT'];
    }

    /** @return list<string> */
    public static function all(): array
    {
        return [...self::remote(), 'CASH', 'CARD'];
    }
}
