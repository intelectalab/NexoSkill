<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application\Contracts;

/** Si en esta institución se puede usar la IA: con la llave de la plataforma o con la suya. */
interface AiAccess
{
    public function isOpen(): bool;
}
