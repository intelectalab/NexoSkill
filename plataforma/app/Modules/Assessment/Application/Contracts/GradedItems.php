<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application\Contracts;

use Carbon\CarbonImmutable;
use Illuminate\Validation\ValidationException;

/** La configuración de cuestionarios y tareas, para armar el curso y publicarlo. Quien llama ya comprobó que puede editarlo. */
interface GradedItems
{
    /**
     * @param  list<string>  $ids
     * @return array<string, array<string, mixed>> por elemento
     */
    public function load(string $courseId, array $ids): array;

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ValidationException con los campos en «graded.…»
     */
    public function save(string $courseId, string $itemId, string $type, array $data): void;

    /**
     * Por qué un examen todavía no se puede publicar, dicho para el docente. Null: está bien.
     *
     * @param  array<string, mixed>  $settings
     */
    public function problem(string $courseId, array $settings, ?string $opensAt, ?string $closesAt): ?string;

    /** El plazo de una tarea. */
    public function moveDue(string $itemId, CarbonImmutable $to): void;

    /**
     * ¿Algún alumno ya entregó o tiene nota en uno de estos?
     *
     * @param  list<string>  $ids
     */
    public function hasWork(array $ids): bool;

    /** @return array<string, mixed> cómo se calcula la nota del curso, para la foto que se publica */
    public function grading(string $courseId): array;

    /**
     * Los pesos, los grupos y la escala de un curso, en otro que se copió de él.
     *
     * @param  array<string, string>  $items  el elemento nuevo de cada uno
     */
    public function copyGrading(string $fromCourse, string $toCourse, array $items): void;

    /**
     * Lo duplicado en el mismo curso queda en el grupo de notas del original.
     *
     * @param  array<string, string>  $items  la copia de cada uno
     */
    public function copyGroups(array $items): void;
}
