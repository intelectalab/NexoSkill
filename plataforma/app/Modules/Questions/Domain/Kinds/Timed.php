<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

/** Un juego con tiempo total, o sin él. Lo mide el servidor desde que el alumno toca «Empezar». */
trait Timed
{
    /** @var list<int> lo que se puede elegir, en segundos */
    private const array SECONDS = [60, 120, 180, 300, 600, 900];

    /** Lo que tarda en llegar una jugada enviada en el último instante. */
    private const int GRACE = 1500;

    /**
     * @param  array<string, mixed>  $prompt
     * @param  array<string, mixed>  $state
     */
    private static function late(array $prompt, array $state, int $now): ?int
    {
        return $prompt['seconds'] === null ? null : $now - (int) $state['started'] - 1000 * (int) $prompt['seconds'];
    }

    /**
     * Lo que falta, en milisegundos. Null si no hay tiempo, si todavía no empieza o si ya terminó.
     *
     * @param  array<string, mixed>  $prompt
     * @param  array<string, mixed>  $state
     */
    private static function left(array $prompt, array $state, int $now): ?int
    {
        $late = $state['started'] === null || $state['over'] ? null : self::late($prompt, $state, $now);

        return $late === null ? null : max(0, -$late);
    }

    /**
     * @param  array<string, mixed>  $prompt
     * @param  array<string, mixed>  $state
     */
    private static function waits(array $prompt, array $state): bool
    {
        return $prompt['seconds'] !== null && $state['started'] === null;
    }
}
