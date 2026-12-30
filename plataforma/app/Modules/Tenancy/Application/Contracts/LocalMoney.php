<?php

declare(strict_types=1);

namespace App\Modules\Tenancy\Application\Contracts;

use App\Shared\Money\Currency;
use Illuminate\Support\Facades\DB;

/** La moneda de la institución de esta petición. La de lo que NexoSkill le cobra es siempre el sol. */
final class LocalMoney
{
    public static function currency(): Currency
    {
        return Currency::tryFrom((string) DB::table('tenant_settings')->value('currency')) ?? Currency::Sol;
    }

    public static function country(): string
    {
        return (string) (DB::table('tenant_settings')->value('country') ?? 'PE');
    }

    public static function write(string|float|int $amount): string
    {
        return self::currency()->write($amount);
    }
}
