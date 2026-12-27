<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

/** Lo que se le pide a la IA para un banco. Viaja cifrado a la cola y no se guarda en la base. */
final readonly class QuestionOrder
{
    /** @param list<string> $kinds */
    public function __construct(
        public string $bankId,
        public ?string $topicId,
        public string $topic,
        public int $level,
        public int $count,
        public array $kinds,
        public string $material,
    ) {}
}
