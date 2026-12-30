<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Contracts;

/** Lo que las notas del curso necesitan de los cuestionarios y de las respuestas abiertas. */
interface QuizResults
{
    /**
     * @param  list<string>  $questionIds
     * @param  bool  $games  se corrige al momento, así que admite juegos
     * @return array{questions: list<string>, message: string}|null los que no sirven en un cuestionario
     */
    public function unusable(string $courseId, array $questionIds, bool $games = false): ?array;

    /** @return list<array{id: string, parent: string|null, unit: string, title: string, path: string, depth: int, course: bool, counts: array<int, int>}> de qué categorías se puede pedir al azar, con cuántas por nivel */
    public function topics(string $courseId, bool $games = false): array;

    /**
     * Qué falta para sacar esas preguntas al azar, dicho para el docente. Null: alcanza.
     *
     * @param  list<array{topic: string, level: int|null, count: int, points: float|int|string}>  $picks
     * @param  list<string>  $fixed  las que van siempre
     */
    public function shortage(string $courseId, array $picks, array $fixed, bool $games = false): ?string;

    /** Cómo se guarda la clave de un examen: nadie la vuelve a ver. */
    public function hashCode(string $code): string;

    /**
     * Hasta cuándo puede rendir quien tiene otra fecha. Quien llama ya comprobó de quién puede preguntar.
     *
     * @param  list<string>  $itemIds
     * @return array<string, array<string, string>> por elemento y alumno
     */
    public function closings(array $itemIds, ?string $studentId = null): array;

    /**
     * La nota de cada alumno en cada cuestionario, según qué intento vale. Mientras falte calificar un intento no hay nota.
     *
     * @param  array<string, string>  $policies  BEST, AVERAGE, LAST o FIRST, por elemento
     * @param  list<string>|null  $studentIds  null: todos
     * @return array<string, array<string, array{percent: float|null, state: string}>> por elemento y alumno. state: OPEN, REVIEW o DONE
     */
    public function grades(array $policies, ?array $studentIds): array;

    /**
     * @param  list<string>  $itemIds
     */
    public function hasAttempts(array $itemIds): bool;

    /**
     * En qué va cada quien en esos cuestionarios, para avisarle a tiempo. Quien no aparece no empezó.
     *
     * @param  list<string>  $itemIds
     * @return array<string, array{minutes: int|null, people: array<string, array{done: bool, answered: int}>, except: array<string, array{percent: int, attempts: int}>}> por elemento. «minutes»: la mediana de quienes lo terminaron, si son cinco o más
     */
    public function advance(array $itemIds): array;

    /**
     * Cómo salió un cuestionario que ya cerró, con el primer intento de cada quien.
     *
     * @return array{finished: int, waiting: int, average: float|null, hardest: array{question: string, failed: int}|null} «hardest»: la que más fallaron, si la respondieron diez o más
     */
    public function outcome(string $itemId): array;

    /** Empezó un cuestionario y todavía no lo entrega. */
    public function inProgress(string $studentId, string $itemId): bool;

    /**
     * Intentos con respuestas abiertas por calificar, del más antiguo al más nuevo.
     *
     * @param  list<string>  $courseIds
     * @return list<array{id: string, course_id: string, item_id: string, student_id: string, answers: int, at: string}>
     */
    public function toReview(array $courseIds): array;
}
