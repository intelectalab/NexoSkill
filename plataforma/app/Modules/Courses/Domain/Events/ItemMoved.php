<?php

declare(strict_types=1);

namespace App\Modules\Courses\Domain\Events;

/** Cambió la fecha de algo que los alumnos ya veían y que se califica, o de una clase. */
final readonly class ItemMoved
{
    /** @param 'OPENS'|'CLOSES'|'DUE'|'CLASS' $kind qué fecha */
    public function __construct(public string $courseId, public string $itemId, public string $title, public string $kind, public ?string $from, public string $to) {}
}
