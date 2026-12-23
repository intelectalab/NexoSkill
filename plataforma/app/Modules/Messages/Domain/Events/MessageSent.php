<?php

declare(strict_types=1);

namespace App\Modules\Messages\Domain\Events;

/** Hay un mensaje y quien lo recibe estaba al día: con mensajes sin leer no se le avisa otra vez. */
final readonly class MessageSent
{
    /** @param list<string> $to */
    public function __construct(public string $threadId, public string $messageId, public array $to, public string $from, public string $studentName) {}
}
