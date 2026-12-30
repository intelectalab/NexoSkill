<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Contracts;

/**
 * Los intentos de un simulacro. Se rinden con el motor de los cuestionarios: guardado continuo, reloj del servidor y
 * entrega automática. No cambian ninguna nota ni lo que el alumno domina.
 *
 * @phpstan-type Area array{id: string, name: string, topics: list<string>, level: string, count: int, points: float, questions: list<string>}
 * @phpstan-type AreaScore array{right: int, wrong: int, blank: int, partial: int, total: int, points: float, max: float}
 * @phpstan-type Score array{attempt_id: string, points: float, max: float, minutes: int, finished_at: string, areas: array<string, AreaScore>}
 */
interface MockBank
{
    /**
     * Cuántas preguntas sirven para un simulacro, por tema y nivel: las que se corrigen solas y no están en un cuestionario.
     *
     * @param  list<string>|null  $courseIds  además del banco general. null: las de todos los cursos
     * @return array<string, array{id: string, unit: string, title: string, path: string, course_id: string|null, counts: array<int, int>}> por tema
     */
    public function topics(?array $courseIds): array;

    /**
     * De las elegidas una por una, las que no sirven.
     *
     * @param  list<string>  $questionIds
     * @return list<string>
     */
    public function unfit(array $questionIds, ?string $courseId): array;

    /**
     * La primera área que podría quedarse sin preguntas, contando las que comparte con otras. Sin faltantes, siempre alcanza.
     *
     * @param  list<Area>  $areas
     * @return array{area: int, has: int, needs: int}|null
     */
    public function shortage(array $areas, ?string $courseId): ?array;

    /**
     * Un ejemplo de lo que recibiría un alumno, sin las respuestas.
     *
     * @param  list<Area>  $areas
     * @return list<array{id: string, area: string, kind: string, prompt: array<string, mixed>}>
     */
    public function sample(array $areas, ?string $courseId, string $personId): array;

    /**
     * Sigue el intento que dejó a medias o empieza otro. Las preguntas quedan fijas en ese intento.
     *
     * @param  list<Area>  $areas
     */
    public function start(string $studentId, string $mockId, ?string $courseId, array $areas, float $penalty, int $minutes, ?int $attempts, ?string $closesAt): string;

    /** @return string el simulacro de ese intento */
    public function mockOf(string $studentId, string $attemptId): string;

    /**
     * El intento, para seguir respondiendo o para revisarlo.
     *
     * @param  bool  $answers  si ya se pueden ver las respuestas correctas. Con un intento abierto, no se ven
     * @return array{paper: array<string, mixed>, score: Score|null}
     */
    public function show(string $studentId, string $attemptId, bool $answers): array;

    /** @return array<string, list<array{id: string, number: int, open: bool, points: float|null, max: float|null, finished_at: string|null}>> por simulacro, en orden */
    public function attempts(string $studentId): array;

    /**
     * El mejor intento de cada alumno.
     *
     * @return array<string, Score> por alumno, del puntaje más alto al más bajo
     */
    public function results(string $mockId): array;

    /** @return array{stem: string, wrong: int, seen: int}|null la que más fallan */
    public function hardest(string $mockId): ?array;

    /** @return array{place: int, of: int}|null con su mejor intento. Los empatados comparten puesto */
    public function rank(string $mockId, string $studentId): ?array;

    /**
     * Cuántos alumnos empezaron cada uno.
     *
     * @return array<string, int>
     */
    public function taken(): array;
}
