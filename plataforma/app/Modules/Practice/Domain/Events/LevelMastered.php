<?php

declare(strict_types=1);

namespace App\Modules\Practice\Domain\Events;

/** Un alumno pasó a dominar un nivel de un tema. Si después falla y lo recupera, ocurre otra vez. */
final readonly class LevelMastered
{
    public function __construct(public string $studentId, public string $topicId, public int $level) {}
}
