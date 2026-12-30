<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Formula;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\NumberText;
use App\Modules\Questions\Domain\Units;

/** Un número con su unidad: se escribe, se elige de una lista, o no lleva. */
trait Amounts
{
    /** El margen es un porcentaje del resultado. Con «absolute», una cantidad en la unidad del docente. */
    private const array USUAL_MARGIN = ['tolerance_type' => 'percent'];

    /** @return array<string, list<string>> */
    private static function amountRules(string $at = ''): array
    {
        return [
            "{$at}formula" => ['required', 'string', 'max:200'],
            "{$at}unit" => ['nullable', 'string', 'max:30'],
            "{$at}others" => ['nullable', 'array', 'list', 'max:5'],
            "{$at}others.*" => ['required', 'string', 'max:30'],
            "{$at}tolerance" => ['nullable', 'numeric', 'between:0,1000000000'],
            "{$at}tolerance_type" => ['nullable', 'in:absolute,percent'],
        ];
    }

    /** @return array<string, string> */
    private static function amountMessages(string $at = ''): array
    {
        return [
            "{$at}formula.*" => 'Escribe cómo se calcula, o el número.',
            "{$at}unit.*" => 'La unidad admite hasta 30 letras.',
            "{$at}others.*" => 'Escribe la unidad, de hasta 30 letras. Admite hasta 5.',
            "{$at}tolerance.*" => 'Escribe el margen con un número, sin signo menos.',
            "{$at}tolerance_type.*" => 'Elige cómo se mide el margen.',
        ];
    }

    /**
     * @param  array<string, mixed>  $clean
     * @return array{prompt: array<string, mixed>, secret: array{formula: string, unit: string, others: list<string>, tolerance: float, tolerance_type?: string}}
     */
    private static function amount(array $clean, Ids $ids, string $at = ''): array
    {
        $unit = self::text($clean['unit'] ?? null);
        $others = array_map(self::text(...), array_values($clean['others'] ?? []));
        if ($unit === '' && $others !== []) {
            self::fail("{$at}unit", 'Escribe cuál es la correcta.');
        }
        if ($unit !== '' && $others === [] && Units::read($unit) === null) {
            self::fail("{$at}unit", 'No conocemos esa unidad. Agrega otras para que el alumno elija de una lista.');
        }
        self::distinct([$unit, ...$others], "{$at}others", 'Hay una unidad repetida.');
        $chips = array_map(fn (string $u): array => ['id' => $ids->next(), 'text' => $u], $others === [] ? [] : [$unit, ...$others]);

        $margin = self::margin($clean, $at);

        return [
            'prompt' => ['unit' => $unit === '' ? 'none' : ($others === [] ? 'write' : 'choose'), 'units' => array_column(Ids::scrambled($chips), 'text')],
            'secret' => ['formula' => trim($clean['formula']), 'unit' => $unit,
                // En el orden del docente: en el prompt van mezcladas con la correcta
                'others' => $others, ...$margin],
        ];
    }

    /**
     * @param  array<string, mixed>  $secret
     * @return array<string, mixed>
     */
    private static function amountForm(array $secret): array
    {
        return ['formula' => $secret['formula'], 'unit' => $secret['unit'], 'others' => $secret['others'],
            ...self::marginForm($secret)];
    }

    /**
     * @param  array<string, mixed>  $clean
     * @return array{tolerance: float, tolerance_type?: string}
     */
    private static function margin(array $clean, string $at = ''): array
    {
        $tolerance = (float) ($clean['tolerance'] ?? 0);
        $own = self::changed($clean, self::USUAL_MARGIN);
        if ($own === [] && $tolerance > 50) {
            self::fail("{$at}tolerance", 'Un porcentaje de 0 a 50.');
        }

        return $own === [] ? ['tolerance' => $tolerance] : ['tolerance' => $tolerance, 'tolerance_type' => 'absolute'];
    }

    /**
     * @param  array<string, mixed>  $secret
     * @return array<string, mixed>
     */
    private static function marginForm(array $secret): array
    {
        return ['tolerance' => $secret['tolerance'] == 0.0 ? '' : $secret['tolerance'], ...array_intersect_key($secret, self::USUAL_MARGIN)];
    }

    /**
     * Cuánto se puede alejar del resultado. Lo último es solo el redondeo de la máquina.
     *
     * @param  array<string, mixed>  $secret
     */
    private static function allowed(float $expected, array $secret): float
    {
        $size = abs($expected);

        return ($secret['tolerance_type'] ?? '') === 'absolute' ? $secret['tolerance'] + $size * 1e-9 + 1e-12 : $size * ($secret['tolerance'] / 100 + 1e-9) + 1e-12;
    }

    /**
     * @param  array<string, mixed>  $prompt
     * @return array{value: string, unit: string}|null
     */
    private static function readAmount(array $prompt, mixed $raw): ?array
    {
        if ($raw === null || $raw === []) {
            return null;
        }
        $value = is_array($raw) ? $raw['value'] ?? '' : null;
        $unit = is_array($raw) ? $raw['unit'] ?? '' : null;
        if (! is_string($value) || ! is_string($unit) || mb_strlen($value) > 40 || mb_strlen($unit) > 40) {
            throw InvalidResponse::foreign();
        }
        [$value, $unit] = [trim($value), trim($unit)];
        if ($value === '') {
            return null;
        }
        if (NumberText::readings($value) === []) {
            throw new InvalidResponse('No entendemos ese número. Escríbelo como 12, 3.5, 3/4 o 6.02e23. La unidad va aparte.');
        }
        if (in_array($prompt['unit'], ['none', 'shown'], true)) {
            return ['value' => $value, 'unit' => ''];
        }
        if ($unit === '') {
            throw new InvalidResponse('Falta la unidad. No gastaste el intento.');
        }
        if ($prompt['unit'] === 'choose' && ! in_array($unit, $prompt['units'], true)) {
            throw InvalidResponse::foreign();
        }
        if ($prompt['unit'] === 'write' && Units::read($unit) === null) {
            throw new InvalidResponse("No conocemos la unidad «{$unit}». Escríbela como m/s, kg o N·m. No gastaste el intento.");
        }

        return ['value' => $value, 'unit' => $unit];
    }

    /**
     * @param  array<string, mixed>  $secret
     * @param  array{value: string, unit: string}  $given
     */
    private static function amountRight(float $expected, array $secret, array $given): bool
    {
        if ($given['unit'] !== '' && ! Units::same($given['unit'], $secret['unit'])) {
            return false;
        }

        return array_any(self::amountsIn($secret['unit'], $given), fn (float $value): bool => abs($value - $expected) <= self::allowed($expected, $secret));
    }

    /**
     * Lo que escribió, pasado a la unidad del docente.
     *
     * @param  array{value: string, unit: string}  $given
     * @return list<float>
     */
    private static function amountsIn(string $unit, array $given): array
    {
        $values = NumberText::readings($given['value']);

        return $given['unit'] === '' ? $values : array_map(fn (float $v): float => Units::convert($v, $given['unit'], $unit), $values);
    }

    private static function amountText(float $value, string $unit): string
    {
        return trim(Formula::show($value, fmod($value, 1) == 0.0 ? 15 : 6).' '.$unit);
    }

    /** @param non-empty-list<int|string> $items */
    private static function enumerate(array $items): string
    {
        $last = array_pop($items);

        return $items === [] ? (string) $last : implode(', ', $items)." y $last";
    }
}
