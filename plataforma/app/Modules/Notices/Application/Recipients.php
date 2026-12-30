<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Courses\Application\Contracts\CourseCategories;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\Guardianship;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;

/** A quién le llega un anuncio: de un curso, de una categoría de cursos o, sin ninguno de los dos, de toda la institución. */
final readonly class Recipients
{
    public function __construct(private TenantContext $context, private CourseDirectory $courses, private CourseCategories $categories, private ChildClassrooms $classrooms, private StudentDirectory $people, private Guardianship $families) {}

    /** @return list<string> */
    public function of(string $audience, ?string $courseId, ?string $categoryId = null): array
    {
        return $this->gather($audience, $courseId, $categoryId, fn (array $students): array => $students);
    }

    /**
     * A quiénes se les pide confirmar: a los mismos, salvo a los niños que entran a su propia pantalla, donde no hay anuncios.
     *
     * @return list<string>
     */
    public function confirming(string $audience, ?string $courseId, ?string $categoryId, string $authorId): array
    {
        return array_values(array_diff($this->gather($audience, $courseId, $categoryId, fn (array $students): array => array_values(array_diff($students, $this->classrooms->children($students)))), [$authorId]));
    }

    /** @return array<string, list<string>> las familias, con cuáles de sus hijos; en toda la institución, también la que aún no tiene a ninguno */
    public function families(?string $courseId, ?string $categoryId = null): array
    {
        return $courseId === null && $categoryId === null
            ? [...array_fill_keys($this->people->withRole('PARENT'), []), ...$this->families->familiesOf(null)]
            : $this->families->familiesOf($this->students($courseId, $categoryId));
    }

    /**
     * @param  callable(list<string>): list<string>  $some
     * @return list<string>
     */
    private function gather(string $audience, ?string $courseId, ?string $categoryId, callable $some): array
    {
        return array_values(array_unique([
            ...(in_array($audience, ['ALL', 'STUDENTS'], true) ? $some($this->students($courseId, $categoryId)) : []),
            ...($courseId === null && $categoryId === null && in_array($audience, ['ALL', 'TEACHERS'], true) ? $this->people->withRole('TEACHER') : []),
            ...(in_array($audience, ['ALL', 'PARENTS'], true) ? array_keys($this->families($courseId, $categoryId)) : []),
        ]));
    }

    /** @return list<string> */
    private function students(?string $courseId, ?string $categoryId): array
    {
        return match (true) {
            $courseId !== null => $this->context->elevate(fn (): array => $this->courses->students($courseId)),
            $categoryId !== null => $this->context->elevate(fn (): array => $this->categories->students($categoryId)),
            default => $this->people->withRole('STUDENT'),
        };
    }
}
