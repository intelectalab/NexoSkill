<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Contracts;

/**
 * Las preguntas para practicar y sus prácticas. Nunca entrega una reservada para evaluar ni una que esté en un
 * cuestionario. Quien llama guarda qué aprendió el alumno, en la misma transacción que la respuesta.
 */
interface PracticeBank
{
    /**
     * Los temas con algo que practicar para quien está en esos cursos: los suyos, lo que sus docentes trajeron del
     * banco general y lo que la institución dejó abierto. Lo demás del banco general no sale.
     *
     * @param  list<string>  $courseIds
     * @param  bool  $all  para el personal, que elige: todo el banco general
     * @return array<string, array{id: string, unit: string, title: string, path: string, course_id: string|null, brought_by: list<string>, before: list<string>, levels: list<int>, questions: int}> en el orden del docente
     */
    public function topics(array $courseIds, bool $all = false): array;

    /**
     * Cuántas quedan fuera solo porque no tienen nivel: se dice al elegir, para que nadie las busque.
     *
     * @param  list<string>  $courseIds
     */
    public function withoutLevel(array $courseIds): int;

    public function concept(string $topicId): string;

    /**
     * De estas preguntas, las que hoy se pueden practicar.
     *
     * @param  list<string>  $questionIds
     * @param  list<string>  $courseIds
     * @return array<string, array{id: string, topic_id: string, topic: string, level: int, stem: string}>
     */
    public function usable(array $questionIds, array $courseIds): array;

    /**
     * Sigue la práctica que dejó a medias en ese nivel o empieza otra: primero las pendientes, después las que
     * nunca vio y al final las que respondió hace más tiempo. Entre ellas van repasos de otros temas, hasta un tercio
     * redondeado hacia arriba: los que ya tocan y, si no alcanzan, de lo que ya practicó.
     *
     * @param  list<string>  $courseIds
     * @param  list<string>  $pending
     * @param  list<string>  $due  preguntas que toca repasar hoy
     * @param  array<string, list<int>>  $known  los niveles que ya practicó de cada tema
     * @return string la práctica
     */
    public function start(string $studentId, string $topicId, int $level, array $courseIds, array $pending, array $due, array $known, int $size): string;

    /** @param list<string> $questionIds */
    public function startDrill(string $studentId, array $questionIds, int $size): string;

    /** @return array{id: string, topic_id: string|null, level: int|null, finished: bool, questions: list<array<string, mixed>>, about: list<array{question_id: string, topic_id: string, topic: string, level: int}>} «about»: de qué es cada pregunta, en el mismo orden */
    public function open(string $studentId, string $practiceId): array;

    /**
     * Corrige una respuesta. «counts» es falso si la pregunta sigue abierta o si la petición es repetida.
     *
     * @param  array<array-key, mixed>  $response
     * @return array{result: array<string, mixed>, finished: bool, counts: bool, try: int, question_id: string, topic_id: string, level: int}
     */
    public function answer(string $studentId, string $practiceId, string $questionItemId, string $key, array $response): array;

    /**
     * Coloca o toca una sola pieza de una lámina y le dice cómo quedó, una vez por pieza y antes de comprobar.
     *
     * @return array{right: bool, feedback: string, hint: string}|null null: aquí no se dice
     */
    public function piece(string $studentId, string $practiceId, string $questionItemId, string $piece, string $target): ?array;

    /** @return array<string, mixed> una pregunta que ya respondió, con su respuesta y la correcta */
    public function answered(string $studentId, string $questionItemId): array;

    /**
     * Sus últimas prácticas, de la más nueva a la más antigua. Las que abrió y no respondió no cuentan.
     *
     * @return list<array{id: string, topic_id: string|null, topic: string|null, level: int|null, finished: bool, at: string, right: int, total: int}>
     */
    public function history(string $studentId): array;
}
