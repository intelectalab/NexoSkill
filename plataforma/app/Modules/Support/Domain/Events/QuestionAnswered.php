<?php

declare(strict_types=1);

namespace App\Modules\Support\Domain\Events;

final readonly class QuestionAnswered
{
    public function __construct(public string $ticketId, public string $authorId, public string $subject, public bool $solved = false) {}
}
