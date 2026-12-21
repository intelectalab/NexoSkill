<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/**
 * Un tipo que se responde jugada por jugada. El tablero lo guarda el servidor: al navegador solo llega lo
 * que el alumno ya descubrió. Al terminar, grade() recibe el tablero como respuesta.
 *
 * La semilla hace que el mismo intento siempre reparta igual. El tiempo va en milisegundos.
 *
 * @phpstan-type State array<string, mixed>
 */
interface Game extends Kind
{
    /**
     * @param  array<string, mixed>  $secret
     * @return State
     */
    public function start(array $secret, int $seed): array;

    /**
     * @param  array<string, mixed>  $prompt
     * @param  array<string, mixed>  $secret
     * @param  State  $state
     * @param  array<array-key, mixed>  $move
     * @return State
     *
     * @throws InvalidResponse si la jugada no se puede hacer. El tablero no cambia
     */
    public function move(array $prompt, array $secret, array $state, array $move, int $seed, int $now): array;

    /**
     * Lo que se ve del tablero ahora.
     *
     * @param  array<string, mixed>  $prompt
     * @param  array<string, mixed>  $secret
     * @param  State  $state
     * @return array<string, mixed>
     */
    public function view(array $prompt, array $secret, array $state, int $seed, int $now): array;

    /** @param State $state */
    public function over(array $state): bool;
}
