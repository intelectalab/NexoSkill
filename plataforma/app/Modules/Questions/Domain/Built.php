<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/** Una pregunta ya separada en lo que se ve y lo que no. */
final readonly class Built
{
    /**
     * @param  array<string, mixed>  $prompt
     * @param  array<string, mixed>  $secret
     * @param  array<string, string>  $feedback  por identificador de opción, qué decir a quien la eligió
     */
    public function __construct(
        public array $prompt,
        public array $secret,
        public array $feedback = [],
        public float $maxPoints = 1,
    ) {}
}
