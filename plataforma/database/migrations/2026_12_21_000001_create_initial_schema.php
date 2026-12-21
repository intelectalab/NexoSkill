<?php

declare(strict_types=1);

use App\Shared\Database\SqlMigration;

return new class extends SqlMigration
{
    protected function files(): array
    {
        return [
            '01_contexto', '02_base', '03_personas', '04_contenido', '05_evaluacion', '06_aprendizaje',
            '07_campus', '08_participacion', '09_resolucion', '10_tipos_de_actividad',
        ];
    }
};
