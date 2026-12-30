<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Domain;

use InvalidArgumentException;

/**
 * Escala con la que se pone y se muestra una nota. La nota se guarda siempre en porcentaje (0 a 100).
 */
final readonly class GradingScale
{
    /** @param list<array{label:string,from:float}> $bands de mayor a menor; solo para letras */
    private function __construct(public ?float $max, public int $decimals, public array $bands, public float $passPercent) {}

    public static function points(float $max, int $decimals = 1, ?float $passPercent = null): self
    {
        if ($max < 1 || $max > 1000 || $decimals < 0 || $decimals > 2) {
            throw new InvalidArgumentException('La base va de 1 a 1000, con 0 a 2 decimales.');
        }

        return new self($max, $decimals, [], self::pass($passPercent ?? ($max === 20.0 ? 52.5 : 55.0)));
    }

    /** @param list<array{label:string,from:float|int}> $bands */
    public static function letters(array $bands, ?float $passPercent = null): self
    {
        usort($bands, fn ($a, $b) => $b['from'] <=> $a['from']);
        $labels = array_map(fn ($b) => trim($b['label']), $bands);
        $from = array_map(fn ($b) => (float) $b['from'], $bands);
        $bad = match (true) {
            count($bands) < 2 || count($bands) > 8 => 'Usa entre 2 y 8 letras.',
            in_array('', $labels, true) => 'Hay una letra vacía.',
            count(array_unique($labels)) !== count($labels) => 'Hay dos letras iguales.',
            count(array_unique($from)) !== count($from) => 'Dos letras empiezan en el mismo porcentaje.',
            end($from) !== 0.0 => 'La letra más baja debe empezar en 0%.',
            $from[0] >= 100 => 'Los porcentajes van de 0 a 99.',
            default => null,
        };
        if ($bad !== null) {
            throw new InvalidArgumentException($bad);
        }
        $clean = array_map(fn ($l, $f) => ['label' => $l, 'from' => $f], $labels, $from);

        return new self(null, 0, $clean, self::pass($passPercent ?? $from[count($from) - 2]));
    }

    public function isLetters(): bool
    {
        return $this->bands !== [];
    }

    /** Lo que escribió el docente → porcentaje. Una letra vale el centro de su tramo. */
    public function toPercent(string $input): float
    {
        $input = trim($input);
        if ($this->isLetters()) {
            foreach ($this->bands as $i => $b) {
                if ($b['label'] === $input) {
                    return round(($b['from'] + ($i === 0 ? 100.0 : $this->bands[$i - 1]['from'])) / 2, 2);
                }
            }
            throw new InvalidArgumentException('Elige una letra de la escala.');
        }
        $n = str_replace(',', '.', $input);
        if (! preg_match('/^\d{1,4}(\.\d{1,2})?$/', $n) || (float) $n > $this->max) {
            throw new InvalidArgumentException("La nota va de 0 a {$this->number((float) $this->max, 2)}.");
        }

        return round((float) $n / $this->max * 100, 2);
    }

    /** Lo mismo, para una nota mínima: se llega desde donde empieza esa letra, no desde su centro. */
    public function floor(string $input): float
    {
        foreach ($this->bands as $b) {
            if ($b['label'] === trim($input)) {
                return $b['from'];
            }
        }

        return $this->toPercent($input);
    }

    /** Porcentaje → lo que se ve: «15.5 de 20» o «A». */
    public function show(?float $percent): string
    {
        if ($percent === null) {
            return '—';
        }
        if ($this->isLetters()) {
            foreach ($this->bands as $b) {
                if ($percent >= $b['from'] - 1e-9) {
                    return $b['label'];
                }
            }
        }

        return $this->number($percent / 100 * $this->max, $this->decimals).' de '.$this->number((float) $this->max, 2);
    }

    public function passes(float $percent): bool
    {
        return $percent >= $this->passPercent - 1e-9;
    }

    /** Descuento por atraso: cada día empezado baja la nota obtenida, nunca por debajo de cero. */
    public static function late(float $percent, int $days, float $perDay): float
    {
        return round($percent * max(0.0, 1 - max(0, $days) * $perDay / 100), 2);
    }

    /** El grado más bajo que llega a ese porcentaje: «13.5 de 20» o «A». Null si ninguno llega. */
    public function atLeast(float $percent): ?string
    {
        if ($this->isLetters()) {
            foreach (array_reverse($this->bands) as $b) {
                if ($this->toPercent($b['label']) >= $percent - 1e-9) {
                    return $b['label'];
                }
            }

            return null;
        }
        $step = 10 ** $this->decimals;
        $score = ceil($percent / 100 * $this->max * $step - 1e-6) / $step;

        return $score > $this->max ? null : $this->number($score, $this->decimals).' de '.$this->number((float) $this->max, 2);
    }

    /** Lo que el docente vería escrito en el campo de la nota. */
    public function input(?float $percent): string
    {
        return match (true) {
            $percent === null => '',
            $this->isLetters() => $this->show($percent),
            default => $this->number($percent / 100 * $this->max, 2),
        };
    }

    private static function pass(float $p): float
    {
        return $p >= 0 && $p <= 100 ? $p : throw new InvalidArgumentException('La nota para aprobar va de 0 a 100%.');
    }

    private function number(float $n, int $decimals): string
    {
        $s = number_format($n, $decimals, '.', '');

        return str_contains($s, '.') ? rtrim(rtrim($s, '0'), '.') : $s;
    }
}
