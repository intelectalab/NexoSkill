<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

/** Lo que otros módulos necesitan saber de un curso. */
interface CourseDirectory
{
    /** Detiene la petición: 404 si el curso no existe aquí, 403 si quien la hace no lo edita. */
    public function authorize(string $courseId): void;

    public function canEdit(string $courseId): bool;

    /** ¿Quien hace la petición dicta este curso? Ser administrador no basta. */
    public function teaches(string $courseId): bool;

    /**
     * Las actividades que usan una pregunta, para decirle al docente dónde está.
     *
     * @return list<string> «Actividad» de «Curso»
     */
    public function activitiesWith(string $questionId): array;
}
