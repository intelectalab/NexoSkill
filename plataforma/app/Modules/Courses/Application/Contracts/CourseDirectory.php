<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

/** Lo que otros módulos necesitan saber de un curso. */
interface CourseDirectory
{
    /** Detiene la petición: 404 si el curso no existe aquí, 403 si quien la hace no lo edita. */
    public function authorize(string $courseId): void;

    public function canEdit(string $courseId): bool;

    /** ¿Quien hace la petición dicta este curso? Ser administrador no basta. */
    public function teaches(string $courseId): bool;

    /**
     * Las actividades que usan una pregunta, para decirle al docente dónde está.
     *
     * @return list<string> «Actividad» de «Curso»
     */
    public function activitiesWith(string $questionId): array;

    /**
     * Cuáles de estas preguntas usa alguna actividad, cuestionario, video o simulacro.
     *
     * @param  list<string>  $questionIds
     * @return list<string>
     */
    public function questionsInUse(array $questionIds): array;

    /**
     * Dónde se usa cada una, también en los simulacros. Sin ninguna, no sale.
     *
     * @param  list<string>  $questionIds
     * @return array<string, list<string>>
     */
    public function whereUsed(array $questionIds): array;

    /**
     * Las preguntas que están en algún cuestionario, en borrador o publicado. Nadie las ve antes de rendirlo.
     *
     * @return list<string>
     */
    public function quizQuestions(): array;

    /**
     * Lo que a esa persona le toman, o le pueden tomar, en los cursos que estudia: preguntas elegidas y categorías de donde salen al azar.
     *
     * @return array{questions: list<string>, topics: list<string>}
     */
    public function examsOf(string $studentId): array;

    /**
     * Los temas que esos cursos mandan a practicar, según lo publicado.
     *
     * @param  list<string>  $courseIds
     * @return array<string, list<string>> cursos por tema
     */
    public function practiceTopics(array $courseIds): array;

    /**
     * Los cursos que dicta una persona. Sin decir quién, quien hace la petición.
     *
     * @return array<string, string> título por curso
     */
    public function taught(?string $teacherId = null): array;

    /**
     * Los cursos publicados en los que está ese alumno. Con una parte, los que la tienen: `practice` y `mocks`,
     * abiertos hoy, o `lessons`, sin los que son solo de simulacros.
     *
     * @return array<string, string> título por curso
     */
    public function attended(string $studentId, ?string $part = null): array;

    /**
     * Los nombres de esos cursos, como están en el borrador. Solo para quien ve todos.
     *
     * @param  list<string>  $courseIds
     * @return array<string, string>
     */
    public function titles(array $courseIds): array;

    /**
     * @param  list<string>  $itemIds
     * @return array<string, array{type: string, title: string}>
     */
    public function items(array $itemIds): array;

    /**
     * La foto publicada, o null si está oculto.
     *
     * @return array<string, mixed>|null
     */
    public function published(string $courseId): ?array;

    /**
     * Para el personal: la foto publicada o, si el curso está oculto, la última que tuvo. A un alumno, solo la publicada.
     *
     * @return array<string, mixed>|null null: nunca se mostró
     */
    public function lastPublished(string $courseId): ?array;

    /** Algo de fuera del curso pudo resolver lo que los alumnos todavía no ven: se vuelve a mirar. */
    public function recheck(string $courseId): void;

    /**
     * Los cursos donde hoy está ese alumno y en los que quien hace la petición puede hacer lo que pide la ruta. Una sola consulta.
     *
     * @return list<string>
     */
    public function sharedWith(string $studentId): array;

    /** @return list<string> los alumnos que hoy están en el curso */
    public function students(string $courseId): array;

    /**
     * Quiénes dictan esos cursos.
     *
     * @param  list<string>  $courseIds
     * @return array<string, list<string>> los cursos de cada docente
     */
    public function teachers(array $courseIds): array;

    /** Está en la portada o en una lámina de algún curso, en borrador o publicado. */
    public function showsImage(string $fileId): bool;

    /** Su docente encendió la tabla de posiciones. Entre niños, nunca. */
    public function hasRanking(string $courseId): bool;

    /** Hay algo sin publicar. */
    public function touch(string $courseId): void;
}
