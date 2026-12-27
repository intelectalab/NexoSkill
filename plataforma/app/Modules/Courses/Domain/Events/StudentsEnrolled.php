<?php

declare(strict_types=1);

namespace App\Modules\Courses\Domain\Events;

/** Entraron a un curso publicado. Solo quienes no estaban. */
final readonly class StudentsEnrolled
{
    /**
     * @param  list<string>  $studentIds
     * @param  string  $how  person, list, group, sale, plan, company, training, key, self o wait
     */
    public function __construct(public string $courseId, public string $courseTitle, public array $studentIds, public string $how) {}
}
