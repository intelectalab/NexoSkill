<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Events;

/** Se terminaron de leer los archivos de preguntas que alguien subió, y no se quedó a verlo. */
final readonly class FilesRead
{
    public function __construct(public string $userId, public ?string $courseId, public string $batchId, public int $read, public int $failed) {}
}
