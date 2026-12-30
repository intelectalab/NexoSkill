<?php

declare(strict_types=1);

namespace App\Modules\LiveGames\Domain;

/** Cuánto vale una respuesta: la mitad por acertar y hasta otro tanto por hacerlo rápido. Fallar no resta. */
final class Score
{
    public const int MAX = 1000;

    /**
     * @param  float  $fraction  cuánto acertó, de 0 a 1
     * @param  int  $spent  milisegundos que tardó
     * @param  int  $total  milisegundos que duraba la pregunta
     */
    public static function of(float $fraction, int $spent, int $total): int
    {
        $left = $total <= 0 ? 0 : 1 - min(max($spent, 0), $total) / $total;

        return (int) round(max(0, min(1, $fraction)) * self::MAX * (0.5 + 0.5 * $left));
    }
}
