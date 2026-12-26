<?php

declare(strict_types=1);

use App\Shared\Database\SqlMigration;

return new class extends SqlMigration
{
    protected function files(): array
    {
        return ['51_plantillas_de_certificado_y_correos'];
    }
};
