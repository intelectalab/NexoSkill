<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Modules\Tenancy\Application\Contracts\LocalMoney;

/** Dónde se va a usar lo que se escribe: los ejemplos y los precios son los de ese país. */
final readonly class Place
{
    /** Con su artículo: se lee después de «en». */
    private const array COUNTRIES = [
        'PE' => 'el Perú', 'AR' => 'la Argentina', 'BO' => 'Bolivia', 'BR' => 'el Brasil', 'CL' => 'Chile', 'CO' => 'Colombia', 'CR' => 'Costa Rica', 'DO' => 'la República Dominicana', 'EC' => 'el Ecuador', 'ES' => 'España',
        'GT' => 'Guatemala', 'HN' => 'Honduras', 'MX' => 'México', 'NI' => 'Nicaragua', 'PA' => 'Panamá', 'PY' => 'el Paraguay', 'SV' => 'El Salvador', 'US' => 'los Estados Unidos', 'UY' => 'el Uruguay', 'VE' => 'Venezuela',
    ];

    private const array MONEY = [
        'PEN' => 'soles', 'USD' => 'dólares', 'ARS' => 'pesos argentinos', 'BOB' => 'bolivianos', 'CLP' => 'pesos chilenos', 'COP' => 'pesos colombianos', 'CRC' => 'colones', 'DOP' => 'pesos dominicanos', 'EUR' => 'euros',
        'GTQ' => 'quetzales', 'HNL' => 'lempiras', 'MXN' => 'pesos mexicanos', 'NIO' => 'córdobas', 'PYG' => 'guaraníes', 'UYU' => 'pesos uruguayos', 'VES' => 'bolívares',
    ];

    public function __construct(public string $country, public string $money) {}

    /** El de la institución de esta petición. Quien llama ya tiene permiso de servidor. */
    public static function here(): self
    {
        $currency = LocalMoney::currency();

        return new self(self::COUNTRIES[LocalMoney::country()] ?? self::COUNTRIES['PE'], self::MONEY[$currency->value]." ({$currency->symbol()})");
    }
}
