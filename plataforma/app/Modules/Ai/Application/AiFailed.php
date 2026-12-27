<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use RuntimeException;

/** No hubo respuesta que sirva. Igual pudo costar: por eso lleva lo gastado. */
final class AiFailed extends RuntimeException
{
    /** @param bool $refused no quiso escribir sobre eso: intentarlo otra vez no cambia nada */
    public function __construct(string $why, public readonly ?Spent $spent = null, public readonly bool $refused = false)
    {
        parent::__construct($why);
    }
}
