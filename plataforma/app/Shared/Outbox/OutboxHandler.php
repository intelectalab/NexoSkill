<?php

declare(strict_types=1);

namespace App\Shared\Outbox;

/** Cumple un encargo de la bandeja de salida. Puede correr dos veces si el servidor se corta a la mitad. */
interface OutboxHandler
{
    public const string TAG = 'outbox.handlers';

    public function topic(): string;

    /** @param array<string, mixed> $payload */
    public function handle(array $payload): void;
}
