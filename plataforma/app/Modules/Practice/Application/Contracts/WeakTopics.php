<?php

declare(strict_types=1);

namespace App\Modules\Practice\Application\Contracts;

/** Lo que cada quien tiene por repasar. Quien llama ya comprobó de quién puede preguntar. */
interface WeakTopics
{
    /**
     * El primer tema propio del curso que esa persona falló y todavía no vuelve a dominar.
     *
     * @param  list<string>  $studentIds
     * @return array<string, string> título por alumno; quien no tiene ninguno no aparece
     */
    public function of(string $courseId, array $studentIds): array;
}
