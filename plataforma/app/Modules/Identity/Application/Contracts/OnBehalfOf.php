<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application\Contracts;

use Closure;

/** Para lo que se pide con un enlace secreto y no con una sesión: el enlace ya dijo de quién es. */
interface OnBehalfOf
{
    /**
     * Hace algo viendo solo lo que ve esa persona.
     *
     * @template T
     *
     * @param  Closure(): T  $callback
     * @return T|null null si su cuenta ya no puede entrar
     */
    public function run(string $userId, Closure $callback): mixed;

    /**
     * Lo mismo, una vez con cada uno de sus roles: quien enseña en un curso y estudia en otro necesita los dos.
     *
     * @template T
     *
     * @param  Closure(): T  $callback
     * @return list<T>|null null si su cuenta ya no puede entrar
     */
    public function runWithEachRole(string $userId, Closure $callback): ?array;
}
