<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

/** Cursos que arma otro módulo por encargo de una persona. Quedan sin publicar. */
interface AuthoredCourses
{
    /**
     * A cargo de quien hace la petición, igual que si lo creara a mano.
     *
     * @param  array{title: string, summary: string, difficulty: string|null}  $about
     * @param  list<string>  $sections  sus títulos
     * @return array{id: string, sections: list<string>} el curso y cada sección, en el mismo orden
     */
    public function create(array $about, array $sections): array;

    /** Una página, en el orden que le toca: la lección va primero. Quien llama ya comprobó que puede editarlo. */
    public function addPage(string $courseId, string $sectionId, string $title, string $text): string;

    /**
     * Preguntas para comprobar lo aprendido, sin nota y con intentos libres. Al final de su sección.
     *
     * @param  list<string>  $questionIds
     */
    public function addPractice(string $courseId, string $sectionId, string $title, array $questionIds): string;
}
