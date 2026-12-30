<?php

declare(strict_types=1);

namespace App\Shared\Money;

/** Los países con los que se puede trabajar, con el prefijo de sus teléfonos. Son los mismos de `frontend/src/countries.ts`. */
final class Country
{
    /** Prefijo y cuántos números lleva un celular o un fijo, sin él. */
    public const array ALL = [
        'PE' => ['51', 8, 9], 'AR' => ['54', 10, 11], 'BO' => ['591', 8, 8], 'BR' => ['55', 10, 11], 'CL' => ['56', 9, 9], 'CO' => ['57', 10, 10], 'CR' => ['506', 8, 8], 'DO' => ['1', 10, 10], 'EC' => ['593', 8, 9], 'ES' => ['34', 9, 9],
        'GT' => ['502', 8, 8], 'HN' => ['504', 8, 8], 'MX' => ['52', 10, 11], 'NI' => ['505', 8, 8], 'PA' => ['507', 7, 8], 'PY' => ['595', 9, 9], 'SV' => ['503', 8, 8], 'US' => ['1', 10, 10], 'UY' => ['598', 8, 8], 'VE' => ['58', 10, 10],
    ];

    /** @return list<string> */
    public static function codes(): array
    {
        return array_keys(self::ALL);
    }

    /**
     * El número completo, solo con dígitos y con su país: así lo pide WhatsApp. Uno que empieza con «+» ya lo trae.
     * Null: ese número no puede ser de ese país.
     */
    public static function phone(string $written, string $country): ?string
    {
        $digits = (string) preg_replace('/\D/', '', $written);
        if (str_starts_with(trim($written), '+') || str_starts_with(trim($written), '00')) {
            $digits = str_starts_with(trim($written), '+') ? $digits : substr($digits, 2);

            return preg_match('/^[1-9][0-9]{7,14}$/D', $digits) === 1 ? $digits : null;
        }
        [$prefix, $least, $most] = self::ALL[$country] ?? self::ALL['PE'];
        // «0» para llamar dentro del país no va en el número internacional
        $digits = ltrim($digits, '0');
        if (str_starts_with($digits, $prefix) && strlen($digits) >= strlen($prefix) + $least && strlen($digits) <= strlen($prefix) + $most && strlen($digits) > $most) {
            return $digits;
        }

        return strlen($digits) >= $least && strlen($digits) <= $most ? $prefix.$digits : null;
    }
}
