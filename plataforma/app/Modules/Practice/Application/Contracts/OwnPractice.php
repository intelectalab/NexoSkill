<?php

declare(strict_types=1);

namespace App\Modules\Practice\Application\Contracts;

/** Lo que un alumno puede pedir que le expliquen: solo lo suyo, y solo de lo que hoy puede practicar. */
interface OwnPractice
{
    /**
     * Una pregunta que falló al practicar y ya está cerrada. Nunca una de un examen, ni una que el docente ya reservó para evaluar.
     *
     * @return array{topic: string, level: int, prompt: array<string, mixed>, response: mixed, explanation: string}|null
     */
    public function failed(string $studentId, string $questionItemId): ?array;

    /** @return array{title: string, unit: string, concept: string, course_id: string|null, before: list<string>, levels: array<int, string>}|null cómo va en cada nivel que tiene preguntas; `before`: lo que conviene saber antes */
    public function topic(string $studentId, string $topicId): ?array;

    /**
     * Lo que más falla, sin sus respuestas. Con un curso, solo lo de ese curso.
     *
     * @return list<array{topic: string, level: int, stem: string, times: int}>
     */
    public function weak(string $studentId, ?string $courseId, int $most): array;
}
