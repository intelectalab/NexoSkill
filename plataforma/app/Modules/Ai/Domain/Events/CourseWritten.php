<?php

declare(strict_types=1);

namespace App\Modules\Ai\Domain\Events;

/** Terminó de escribirse, o de fallar, el último tema pendiente de un curso con IA. */
final readonly class CourseWritten
{
    /** @param string $key  lo que lo hace único: llega una vez por intento */
    public function __construct(public string $userId, public string $title, public int $ready, public int $total, public string $key) {}
}
