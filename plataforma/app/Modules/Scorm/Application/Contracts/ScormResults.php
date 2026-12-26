<?php

declare(strict_types=1);

namespace App\Modules\Scorm\Application\Contracts;

interface ScormResults
{
    /**
     * La nota que puso cada paquete. Quien llama ya decidió de quién se puede ver.
     *
     * @param  array<string, string>  $policies  BEST o LAST, por elemento
     * @param  list<string>  $studentIds
     * @return array<string, array<string, array{percent: float|null, state: string}>> por elemento y alumno
     */
    public function grades(array $policies, array $studentIds): array;
}
