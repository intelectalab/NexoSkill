<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Practice\Domain\Events\PracticeFinished;

/** La «Práctica por niveles» de un curso se completa al terminar una de ese tema y nivel, se empiece desde donde se empiece. */
final readonly class CompletePractice
{
    public function __construct(private LearnerCourse $courses) {}

    public function handle(PracticeFinished $event): void
    {
        $this->courses->practiced($event->studentId, $event->topicId, $event->level);
    }
}
