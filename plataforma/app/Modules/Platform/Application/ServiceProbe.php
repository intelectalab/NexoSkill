<?php

declare(strict_types=1);

namespace App\Modules\Platform\Application;

/** Comprueba un servicio del que depende la plataforma. */
interface ServiceProbe
{
    public function code(): string;

    /** Una excepción cuenta como servicio caído. */
    public function check(): bool;
}
