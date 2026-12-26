<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Domain;

use InvalidArgumentException;

/**
 * Con qué se mira un trabajo: criterios sueltos, que se cumplen o no, y criterios con niveles, que suman puntos.
 *
 * @phpstan-type Level array{label: string, points: float}
 * @phpstan-type Criterion string|array{name: string, levels: list<Level>}
 * @phpstan-type Mark array{name: string, met: bool, levels: list<Level>, chosen: int|null}
 */
final readonly class Rubric
{
    public const int CRITERIA = 10;

    public const int LEVELS = 6;

    /**
     * @param  array<array-key, mixed>  $raw  lo que escribió el docente
     * @return list<Criterion>
     */
    public static function clean(array $raw): array
    {
        $clean = [];
        foreach ($raw as $one) {
            if (is_string($one)) {
                $name = self::text($one, 200, 'Cada criterio admite hasta 200 letras.');
                $name === '' || $clean[] = $name;

                continue;
            }
            if (! is_array($one) || ! is_string($one['name'] ?? null) || ! is_array($one['levels'] ?? null)) {
                throw new InvalidArgumentException('Revisa los criterios.');
            }
            $name = self::text($one['name'], 200, 'Cada criterio admite hasta 200 letras.');
            if ($name === '') {
                throw new InvalidArgumentException('Escribe qué se mira en cada criterio con niveles.');
            }
            $clean[] = ['name' => $name, 'levels' => self::levels($name, $one['levels'])];
        }
        if (count($clean) > self::CRITERIA) {
            throw new InvalidArgumentException('Hasta '.self::CRITERIA.' criterios.');
        }

        return $clean;
    }

    /**
     * Lo que se marcó al calificar, con el criterio tal como estaba: si después cambia la rúbrica, esto no.
     *
     * @param  list<Criterion>  $criteria
     * @param  list<int>  $met  los sueltos que cumple
     * @param  array<array-key, int>  $levels  el nivel elegido de cada criterio que los tiene
     * @return list<Mark>
     */
    public static function marks(array $criteria, array $met = [], array $levels = []): array
    {
        return array_map(function (int $i, string|array $one) use ($met, $levels): array {
            if (is_string($one)) {
                return ['name' => $one, 'met' => in_array($i, $met, true), 'levels' => [], 'chosen' => null];
            }
            $chosen = $levels[$i] ?? null;

            return ['name' => $one['name'], 'met' => false, 'levels' => $one['levels'], 'chosen' => $chosen !== null && isset($one['levels'][$chosen]) ? $chosen : null];
        }, array_keys($criteria), $criteria);
    }

    /**
     * Lo guardado en una entrega. Antes solo se guardaba qué criterios cumplía: esos se leen con la rúbrica de hoy.
     *
     * @param  list<Criterion>  $criteria
     * @return list<Mark>
     */
    public static function read(?string $json, array $criteria): array
    {
        $stored = json_decode($json ?? '[]', true);
        if (is_array($stored) && isset($stored['marks'])) {
            /** @var list<Mark> */
            return $stored['marks'];
        }
        /** @var list<int> $met */
        $met = is_array($stored) ? array_values($stored) : [];

        return self::marks($criteria, $met);
    }

    /** @return list<Level> */
    private static function levels(string $name, mixed $raw): array
    {
        $levels = [];
        foreach ((array) $raw as $level) {
            $points = is_array($level) ? $level['points'] ?? null : null;
            if (! is_array($level) || ! is_string($level['label'] ?? null) || ! is_numeric($points) || (float) $points < 0 || (float) $points > 100) {
                throw new InvalidArgumentException("En «{$name}», cada nivel lleva un nombre y de 0 a 100 puntos.");
            }
            $label = self::text($level['label'], 120, "En «{$name}», cada nivel admite hasta 120 letras.");
            if ($label === '') {
                throw new InvalidArgumentException("En «{$name}» hay un nivel sin nombre.");
            }
            $levels[] = ['label' => $label, 'points' => round((float) $points, 2)];
        }
        if (count($levels) < 2 || count($levels) > self::LEVELS) {
            throw new InvalidArgumentException("«{$name}» lleva de 2 a ".self::LEVELS.' niveles.');
        }
        if (max(array_column($levels, 'points')) <= 0) {
            throw new InvalidArgumentException("En «{$name}», algún nivel tiene que valer más de 0.");
        }

        return $levels;
    }

    private static function text(string $value, int $max, string $problem): string
    {
        $value = trim($value);

        return mb_strlen($value) > $max ? throw new InvalidArgumentException($problem) : $value;
    }
}
