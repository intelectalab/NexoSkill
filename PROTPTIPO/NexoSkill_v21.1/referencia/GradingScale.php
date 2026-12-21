<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Domain;

use InvalidArgumentException;

/**
 * Escala con la que se pone y se muestra una nota. La nota se guarda siempre en porcentaje (0 a 100).
 *
 * Prueba: php referencia/GradingScale.php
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
            throw new InvalidArgumentException("La nota va de 0 a {$this->number($this->max, 2)}.");
        }

        return round((float) $n / $this->max * 100, 2);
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

        return $this->number($percent / 100 * $this->max, $this->decimals).' de '.$this->number($this->max, 2);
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

if (PHP_SAPI === 'cli' && realpath($_SERVER['argv'][0] ?? '') === __FILE__) {
    $is = function (mixed $got, mixed $want): void {
        static $n = 0;
        $n++;
        if ($got !== $want) {
            throw new \RuntimeException("caso {$n}: ".var_export($got, true).' en vez de '.var_export($want, true));
        }
    };
    $b20 = GradingScale::points(20);
    $b10 = GradingScale::points(10, 2);
    $ad = GradingScale::letters([['label' => 'C', 'from' => 0], ['label' => 'AD', 'from' => 90], ['label' => 'B', 'from' => 55], ['label' => 'A', 'from' => 70]]);
    $is($b20->toPercent('17,5'), 87.5);
    $is($b20->show(87.5), '17.5 de 20');
    $is($b10->show(87.5), '8.75 de 10');
    $is($b20->show(100.0), '20 de 20');
    $is($ad->show(87.5), 'A');
    $is($ad->show(0.0), 'C');
    $is($ad->toPercent('A'), 80.0);
    $is($ad->show($ad->toPercent('AD')), 'AD');
    $is([$b20->passes(52.5), $b20->passes(52.49), $ad->passes(55.0), $ad->passes(54.0)], [true, false, true, false]);
    $is(GradingScale::late(80.0, 1, 10.0), 72.0);
    $is(GradingScale::late(80.0, 12, 10.0), 0.0);
    $is($b20->show(null), '—');
    $fails = 0;
    foreach ([fn () => $b20->toPercent('21'), fn () => $b20->toPercent('-1'), fn () => $b20->toPercent('1e1'), fn () => $ad->toPercent('Z'), fn () => GradingScale::points(0),
        fn () => GradingScale::letters([['label' => 'A', 'from' => 50], ['label' => 'B', 'from' => 10]]), fn () => GradingScale::letters([['label' => 'A', 'from' => 50], ['label' => 'A', 'from' => 0]])] as $f) {
        try {
            $f();
        } catch (InvalidArgumentException) {
            $fails++;
        }
    }
    $is($fails, 7);
    echo "OK: escalas en base 10, base 20 y letras; 7 entradas inválidas rechazadas\n";
}
