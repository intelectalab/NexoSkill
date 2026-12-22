<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

/** Un elemento del curso como lo tiene publicado el alumno. */
interface CourseItems
{
    /**
     * Detiene la petición si el alumno no está en el curso (404) o si el elemento todavía no se le abre (423).
     * Uno que ya cerró sí se entrega, con «closed»: quien llama decide qué se puede hacer todavía.
     *
     * @return array{enrollment_id: string, title: string, closed: bool, closes_at: string|null, content: array<string, mixed>}
     */
    public function open(string $studentId, string $courseId, string $itemId, string $type): array;
}
