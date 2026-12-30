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

    /** El margen es la cantidad misma: 0.1 es desde 0.1 menos hasta 0.1 más. Con «percent», esa parte del resultado. */
    private const array USUAL = ['tolerance_type' => 'absolute'];

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'value' => ['required', 'string', 'max:40'],
            'tolerance' => ['nullable', 'string', 'max:40'],
            'tolerance_type' => ['nullable', 'in:absolute,percent'],
        ], ['value.*' => 'Escribe el resultado.', 'tolerance.*' => 'Escribe el margen con un número, o déjalo vacío.', 'tolerance_type.*' => 'Elige cómo se mide el margen.']);

        $value = trim($clean['value']);
        $own = self::changed($clean, self::USUAL);
        // «0.1 %» también se entiende: el signo sobra
        $tolerance = trim(str_replace(isset($own['tolerance_type']) ? '%' : '', '', self::text($clean['tolerance'] ?? null))) ?: '0';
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

        if (isset($own['tolerance_type']) && NumberText::exact($tolerance) > 50) {
            self::fail('tolerance', 'Un porcentaje de 0 a 50.');
        }

        return new Built([], ['value' => $value, 'tolerance' => $tolerance, ...$own]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['value' => $secret['value'], 'tolerance' => $secret['tolerance'] === '0' ? '' : $secret['tolerance'], ...array_intersect_key($secret, self::USUAL)];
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
        $tolerance = (float) NumberText::exact($secret['tolerance']) * (isset($secret['tolerance_type']) ? abs($expected) / 100 : 1);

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
