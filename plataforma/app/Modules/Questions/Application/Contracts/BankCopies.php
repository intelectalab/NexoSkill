<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Contracts;

/** Para empezar un curso desde otro. Quien llama ya comprobó que puede leer uno y armar el otro. */
interface BankCopies
{
    /**
     * Las preguntas propias del curso se copian; las del banco general siguen siendo las mismas.
     *
     * @return array{questions: array<string, string>, topics: array<string, string>} la nueva de cada una
     */
    public function copy(string $fromCourse, string $toCourse): array;
}
