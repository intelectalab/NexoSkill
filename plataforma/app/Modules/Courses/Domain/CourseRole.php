<?php

declare(strict_types=1);

namespace App\Modules\Courses\Domain;

/** El papel de alguien del personal en un curso. Recorta lo que su rol en la institución ya le permite; nunca le agrega. */
enum CourseRole: string
{
    case Teacher = 'TEACHER';
    case Assistant = 'ASSISTANT';
    case Tutor = 'TUTOR';

    /** Lo que cambia el curso o a su gente. */
    private const array CHANGES = ['courses.create', 'courses.edit', 'courses.publish', 'courses.enroll', 'bank.edit', 'exams.manage', 'certificates.manage'];

    /** @param bool $changes la petición cambia algo; mirar se puede siempre */
    public function may(string $permission, bool $changes = true): bool
    {
        return ! $changes || match ($this) {
            self::Teacher => true,
            self::Assistant => ! in_array($permission, self::CHANGES, true),
            self::Tutor => in_array($permission, ['announcements.send', 'messages.send'], true),
        };
    }
}
