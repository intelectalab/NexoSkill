<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

/** Cómo va cada alumno en la versión publicada de un curso, y qué fechas tiene. Quien llama ya comprobó quién pregunta. */
interface CourseStanding
{
    /**
     * Los cursos publicados que acompaña quien hace la petición: el docente, los que dicta; el administrador, todos.
     *
     * @return array<string, string> título por curso
     */
    public function followed(): array;

    /** @return array<string, string> todos los publicados, sin mirar quién pregunta: para lo que corre solo */
    public function published(): array;

    /**
     * Lo que ven los alumnos, en su orden. Las etiquetas no son un elemento que se abra.
     *
     * @param  list<string>  $courseIds
     * @return list<array{course_id: string, id: string, title: string, type: string, section: string, required: bool, opens_at: string|null, closes_at: string|null, due_at: string|null, groups: list<string>|null}> «groups»: solo lo ven esas secciones
     */
    public function items(array $courseIds): array;

    /**
     * De esos elementos, los que ve ese alumno.
     *
     * @template T of array{groups: list<string>|null}
     *
     * @param  list<T>  $items  como los da `items`
     * @return list<T>
     */
    public function seenBy(string $studentId, array $items): array;

    /**
     * De esos alumnos, los que ven un elemento.
     *
     * @param  list<string>|null  $groups
     * @param  list<string>  $studentIds
     * @return list<string>
     */
    public function among(?array $groups, array $studentIds): array;

    /**
     * Los alumnos que hoy están en el curso.
     *
     * @return list<array{student_id: string, enrolled_at: string, done: list<string>, finished: int, required: int, percent: int}> «done»: los elementos terminados; «finished» de «required» obligatorios
     */
    public function of(string $courseId, ?string $studentId = null): array;

    /**
     * Para quién es cada curso publicado y si se lleva a su ritmo.
     *
     * @param  list<string>  $courseIds
     * @return array<string, array{level: string|null, mode: string}> «level» null: no se eligió, ni en el curso ni en la institución
     */
    public function about(array $courseIds): array;

    /** @return list<object{at: string, value: int}> cada matrícula desde ese momento, sin las anuladas */
    public function enrolledSince(string $at): array;

    /**
     * Las secciones de alumnos de un curso, para comparar una con otra.
     *
     * @return list<array{id: string, name: string}>
     */
    public function groups(string $courseId): array;

    /**
     * Cada cosa terminada en el curso desde ese momento.
     *
     * @param  list<string>  $studentIds
     * @return list<object{at: string, value: int}>
     */
    public function finishedSince(string $courseId, array $studentIds, string $at): array;

    /**
     * Cuántos días pasaron desde la matrícula, o desde que lo empezó otra vez, hasta terminar lo último obligatorio. Quien no terminó no viene.
     *
     * @param  list<string>  $studentIds
     * @return array<string, int> por alumno; terminar el mismo día es 1
     */
    public function daysToFinish(string $courseId, array $studentIds): array;

    /**
     * De qué categoría es cada curso y quiénes lo dictan.
     *
     * @param  list<string>  $courseIds
     * @return array<string, array{category: string|null, teachers: list<string>}>
     */
    public function labels(array $courseIds): array;

    /** @return array<string, int> cuántos cursos dicta cada docente */
    public function coursesByTeacher(): array;
}
