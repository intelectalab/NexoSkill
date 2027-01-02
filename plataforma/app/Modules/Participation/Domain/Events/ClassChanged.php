<?php

declare(strict_types=1);

namespace App\Modules\Participation\Domain\Events;

/** Se guardó una clase en vivo: pudo cambiar de hora, de duración o cancelarse. */
final readonly class ClassChanged
{
    public function __construct(public string $courseId, public string $itemId) {}
}
