<?php

declare(strict_types=1);

use App\Shared\Database\SqlMigration;

return new class extends SqlMigration
{
    protected function files(): array
    {
        return ['94_nombre_corto_y_aviso_al_entrar'];
    }
};
