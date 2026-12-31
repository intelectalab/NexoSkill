<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Contracts;

use Illuminate\Validation\ValidationException;

/** Preguntas para una partida en vivo. Solo los tipos que se responden de un vistazo: opción única, varias respuestas y verdadero o falso. */
interface LiveBank
{
    /**
     * De dónde pueden salir las de ese curso. Sin las que no sirven para jugar.
     *
     * @return array{quizzes: list<array{id: string, title: string, questions: int, all: int}>, topics: list<array{id: string, path: string, questions: int}>}
     */
    public function sources(string $courseId): array;

    /**
     * Un cuestionario solo va entero y en su orden. De lo demás salen al azar, repartidas entre lo elegido y sin repetir ninguna.
     * Las reservadas para evaluar solo salen por su cuestionario.
     *
     * @param  list<string>  $quizIds  cuestionarios del curso
     * @param  list<string>  $topicIds  categorías del banco
     * @return array{titles: list<string>, versions: list<string>}
     */
    public function deal(string $courseId, array $quizIds, array $topicIds, int $count): array;

    /**
     * La pregunta sin su respuesta, con las imágenes enlazadas para esa persona.
     *
     * @return array{kind: string, prompt: array<string, mixed>}
     */
    public function show(string $versionId, int $seed, string $personId): array;

    /**
     * @param  array<array-key, mixed>  $response
     * @return array{response: array<array-key, mixed>, fraction: float}
     *
     * @throws ValidationException si está vacía o no es de esta pregunta
     */
    public function check(string $versionId, int $seed, array $response): array;

    /**
     * Cómo le fue y cuál era la correcta. Quien llama ya comprobó que la pregunta cerró.
     *
     * @param  array<array-key, mixed>|null  $response  null: no respondió
     * @return array<string, mixed>
     */
    public function solve(string $versionId, int $seed, ?array $response): array;
}
