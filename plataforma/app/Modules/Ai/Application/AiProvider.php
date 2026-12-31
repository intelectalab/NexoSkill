<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Modules\Ai\Domain\AccountProblem;
use SensitiveParameter;

/** Quien escribe. Hay uno por proveedor, y cuál toca a cada pedido lo elige `Providers`: lo demás no lo sabe. */
interface AiProvider
{
    /** Sin llave, ni de la plataforma ni de la institución, no se ofrece nada de esto. */
    public function isOpen(): bool;

    /**
     * El mismo, pagando con la cuenta con la que se apartó ese pedido.
     *
     * @throws AiFailed si esa cuenta ya no está
     */
    public function for(string $jobId): self;

    /** @throws AiFailed si no contestó, o no con lo que se le pidió */
    public function ask(Ask $ask): Answer;

    /**
     * Prueba una llave con la llamada más corta posible.
     *
     * @throws AiFailed si el proveedor no contesta
     */
    public function tryKey(#[SensitiveParameter] string $key): ?AccountProblem;
}
