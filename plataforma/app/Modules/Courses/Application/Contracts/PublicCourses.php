<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

/** Los cursos que la institución muestra en su página pública. Es del curso: su precio, si lo tiene, no lo decide. */
interface PublicCourses
{
    /** @return array<string, bool> los que se muestran hoy, y si van primero */
    public function onWeb(): array;

    /** @return array<string, array{public: bool, featured: bool}> cómo está marcado cada curso, se vea o no */
    public function marks(): array;

    /** Null: queda como está. */
    public function mark(string $courseId, ?bool $public, ?bool $featured): void;
}
