<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

/** Lo que costó de verdad una llamada. */
final readonly class Spent
{
    public function __construct(public string $model, public int $inputTokens, public int $outputTokens, public float $usd) {}
}
