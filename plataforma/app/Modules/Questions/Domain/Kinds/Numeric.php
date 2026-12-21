<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use App\Modules\Questions\Domain\NumberText;
use Random\Randomizer;

/** Respuesta numérica, con margen de error. Todo o nada. */
final class Numeric implements Kind
{
    use Common;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'value' => ['required', 'string', 'max:40'],
            'tolerance' => ['nullable', 'string', 'max:40'],
        ], ['value.*' => 'Escribe el resultado.', 'tolerance.*' => 'Escribe el margen con un número, o déjalo vacío.']);

        $value = trim($clean['value']);
        $tolerance = self::text($clean['tolerance'] ?? null) ?: '0';
        foreach (['value' => $value, 'tolerance' => $tolerance] as $field => $text) {
            if (NumberText::isAmbiguous($text)) {
                self::fail($field, "«{$text}» se puede leer de dos formas. Usa el punto para los decimales y no separes los miles.");
            }
            if (NumberText::exact($text) === null) {
                self::fail($field, 'Escribe un número, como 12, 3.5, 3/4 o 6.02e23.');
            }
        }
        if (NumberText::exact($tolerance) < 0) {
            self::fail('tolerance', 'El margen no puede ser negativo.');
        }

        return new Built([], ['value' => $value, 'tolerance' => $tolerance]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['value' => $secret['value'], 'tolerance' => $secret['tolerance'] === '0' ? '' : $secret['tolerance']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return [];
    }

    public function read(array $prompt, array $response): ?array
    {
        $value = $response['value'] ?? null;
        if ($value === null || (is_string($value) && trim($value) === '')) {
            return null;
        }
        if (! is_string($value) || mb_strlen($value) > 40) {
            throw InvalidResponse::foreign();
        }
        if (NumberText::readings($value) === []) {
            throw new InvalidResponse('No entendemos ese número. Escríbelo como 12, 3.5, 3/4 o 6.02e23.');
        }

        return ['value' => trim($value)];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        $expected = (float) NumberText::exact($secret['value']);
        $tolerance = (float) NumberText::exact($secret['tolerance']);

        foreach (NumberText::readings($response['value']) as $given) {
            // El último término es solo el redondeo de la máquina: 0.3 y 0.1 + 0.2
            if (abs($given - $expected) <= $tolerance + 1e-9 * max(abs($given), abs($expected))) {
                return 1;
            }
        }

        return 0;
    }

    public function solution(array $secret): array
    {
        return ['value' => $secret['value']];
    }
}
