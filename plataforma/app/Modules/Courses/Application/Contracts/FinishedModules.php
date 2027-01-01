<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

/** Qué módulos terminó una persona, con la misma regla con la que el curso los da por terminados. */
interface FinishedModules
{
    /**
     * Los módulos publicados que ve, en su orden, y después los que todavía se están llenando. Vacío: no está en el curso, o todavía no se publica.
     *
     * @return list<array{id: string, title: string, done: bool}>
     */
    public function finished(string $studentId, string $courseId): array;

    /**
     * DONE: basta completar todo lo obligatorio. PASS: además se aprueba con la nota mínima del módulo.
     *
     * @return 'DONE'|'PASS'
     */
    public function finishRule(string $courseId): string;
}
