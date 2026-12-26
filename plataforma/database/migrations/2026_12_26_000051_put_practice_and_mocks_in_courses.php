<?php

declare(strict_types=1);

use App\Shared\Database\SqlMigration;

return new class extends SqlMigration
{
    protected function files(): array
    {
        return ['60_practica_y_simulacros_en_el_curso'];
    }
};
