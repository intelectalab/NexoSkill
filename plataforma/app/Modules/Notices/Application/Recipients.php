<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\Guardianship;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;

/** A quién le llega un anuncio. */
final readonly class Recipients
{
    public function __construct(private TenantContext $context, private CourseDirectory $courses, private StudentDirectory $people, private Guardianship $families) {}

    /** @return list<string> */
    public function of(string $audience, ?string $courseId): array
    {
        return [
            ...(in_array($audience, ['ALL', 'STUDENTS'], true) ? ($courseId === null ? $this->people->withRole('STUDENT') : $this->context->elevate(fn (): array => $this->courses->students($courseId))) : []),
            ...($courseId === null && in_array($audience, ['ALL', 'TEACHERS'], true) ? $this->people->withRole('TEACHER') : []),
            ...(in_array($audience, ['ALL', 'PARENTS'], true) ? array_keys($this->families($courseId)) : []),
        ];
    }

    /** @return array<string, list<string>> las familias, con cuáles de sus hijos; en toda la institución, también la que aún no tiene a ninguno */
    public function families(?string $courseId): array
    {
        return $courseId === null
            ? [...array_fill_keys($this->people->withRole('PARENT'), []), ...$this->families->familiesOf(null)]
            : $this->families->familiesOf($this->context->elevate(fn (): array => $this->courses->students($courseId)));
    }
}
