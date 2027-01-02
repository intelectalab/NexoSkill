<?php

declare(strict_types=1);

use App\Shared\Database\SqlMigration;

return new class extends SqlMigration
{
    protected function files(): array
    {
        return ['144_meses_cerrados_y_dueno_del_archivo'];
    }
};
