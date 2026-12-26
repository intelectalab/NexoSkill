<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Contracts;

use Illuminate\Validation\ValidationException;

/**
 * Para llevar preguntas de una institución a otra. Quien llama ya comprobó que las dos partes lo aceptaron.
 *
 * @phpstan-type Bank array{topics: list<array<string, mixed>>, before: list<array{skill_id: string, prerequisite_skill_id: string}>, questions: list<array{question: array<string, mixed>, version: array<string, mixed>, secret: array<string, mixed>}>}
 */
interface BankParcels
{
    /**
     * Las preguntas del banco de un curso, con las que trajo del banco general; o las del banco general. Lo archivado se queda.
     *
     * @return Bank
     */
    public function pack(?string $courseId): array;

    /**
     * Las guarda en el banco de ese curso o en el general. Una que ya se había traído no se repite.
     *
     * @param  Bank  $bank
     * @param  callable(string): string  $newId  el id que le toca aquí a cada una, siempre el mismo
     * @return array{questions: array<string, string>, topics: array<string, string>, added: int} la que toca a cada una
     *
     * @throws ValidationException si no caben en el plan
     */
    public function unpack(array $bank, ?string $courseId, string $owner, callable $newId): array;
}
