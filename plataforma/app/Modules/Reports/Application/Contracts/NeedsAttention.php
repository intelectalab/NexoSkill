<?php

declare(strict_types=1);

namespace App\Modules\Reports\Application\Contracts;

/** A quién conviene mirar primero, con su razón. Es una ayuda, no una calificación: solo para sus docentes y la administración. */
interface NeedsAttention
{
    /**
     * @param  array<string, string>  $courses  título por curso
     * @return list<array{name: string, course: string, reasons: list<string>}> una vez por persona, primero quien reúne más motivos
     */
    public function of(array $courses): array;
}
