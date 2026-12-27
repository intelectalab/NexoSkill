<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

/** Quien escribe. Se cambia en la configuración, sin tocar lo demás. */
interface AiProvider
{
    /** Sin llave no se ofrece nada de esto. */
    public function isOpen(): bool;

    /** @throws AiFailed si no contestó, o no con lo que se le pidió */
    public function ask(Ask $ask): Answer;
}
