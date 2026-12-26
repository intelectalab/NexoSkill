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

    /**
     * Solo esas preguntas, y enteros esos temas. Lo que ese banco ya tiene igual no se repite.
     *
     * @param  list<string>  $questionIds
     * @param  list<string>  $topicIds
     * @return array{questions: array<string, string>, topics: array<string, string>} la que toca a cada una, solo de las propias del otro curso
     */
    public function bring(string $fromCourse, string $toCourse, array $questionIds, array $topicIds): array;
}
