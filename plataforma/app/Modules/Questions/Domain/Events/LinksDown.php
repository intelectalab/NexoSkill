<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Events;

/** Un audio o un video enlazado en sus preguntas se borró o se hizo privado. */
final readonly class LinksDown
{
    /** @param array<string, string> $links el enunciado de una de las preguntas que lo usan, por su dirección */
    public function __construct(public string $userId, public ?string $courseId, public array $links) {}
}
