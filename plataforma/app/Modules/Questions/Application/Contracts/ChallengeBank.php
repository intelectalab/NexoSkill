<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Contracts;

/**
 * Los intentos de un reto: preguntas al azar, una sola oportunidad en cada una y el reloj del servidor. No cambian
 * ninguna nota ni lo que el alumno domina. Quien llama decide el premio.
 *
 * @phpstan-type Closed array{challenge_id: string, percent: float}
 */
interface ChallengeBank
{
    /**
     * Cuántas preguntas hay para retar, por tema y nivel: las mismas que se pueden practicar.
     *
     * @param  list<string>|null  $courseIds  null: las de todos los cursos
     * @return array<string, array{id: string, unit: string, title: string, path: string, course_id: string|null, counts: array<int, int>}> por tema
     */
    public function topics(?array $courseIds): array;

    /**
     * Cuántas quedan fuera solo porque no tienen nivel: se dice al elegir, para que nadie las busque.
     *
     * @param  list<string>|null  $courseIds
     */
    public function withoutLevel(?array $courseIds): int;

    /**
     * Sigue el intento que dejó a medias o empieza otro, con otras preguntas.
     *
     * @param  list<string>  $topicIds
     * @param  list<string>  $courseIds
     */
    public function start(string $studentId, string $challengeId, array $topicIds, int $level, array $courseIds, int $size, ?int $minutes): string;

    /** @return array{id: string, challenge_id: string, finished: bool, reason: string|null, right: int, total: int, percent: float|null, seconds_left: int|null, questions: list<array<string, mixed>>} */
    public function open(string $studentId, string $attemptId): array;

    /**
     * @param  array<array-key, mixed>  $response
     * @return array{result: array<string, mixed>, finished: bool, closed: Closed|null} closed: con esta respuesta terminó
     */
    public function answer(string $studentId, string $attemptId, string $questionItemId, string $key, array $response): array;

    /**
     * Termina ahora: lo que no respondió cuenta como fallado.
     *
     * @return Closed|null null: ya había terminado
     */
    public function finish(string $studentId, string $attemptId): ?array;

    /**
     * Cierra lo que se le venció. Vale lo que respondió a tiempo.
     *
     * @return list<Closed>
     */
    public function closeLate(string $studentId): array;

    /** @return array<string, array{open: string|null, tries: int, best: float|null}> por reto */
    public function attempts(string $studentId): array;
}
