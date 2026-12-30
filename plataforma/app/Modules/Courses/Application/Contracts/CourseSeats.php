<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

/** Dar y quitar un sitio en un curso. Quien llama ya comprobó que puede. */
interface CourseSeats
{
    /** Lo que dice «closed» de un curso lleno: es lo único por lo que se puede esperar. */
    public const string FULL = 'Este curso ya no tiene cupos.';

    /**
     * Matricular dos veces no duplica.
     *
     * @param  list<string>  $studentIds
     * @return int cuántos entraron que no estaban
     */
    public function enroll(string $courseId, array $studentIds, string $how): int;

    /**
     * De esos cursos, en cuáles no puede entrar nadie nuevo hoy y por qué: su fecha, sus cupos o que ya terminó.
     *
     * @param  list<string>  $courseIds
     * @return array<string, string>
     */
    public function closed(array $courseIds): array;

    /** Abre solo las primeras secciones, sin contarlo como alumno. A quien ya está dentro o ya prueba no le cambia nada. */
    public function letTry(string $courseId, string $studentId, int $freeSections): void;

    /** @return list<string> las personas que hoy están en algún curso */
    public function studying(): array;

    /** @return array<string, list<string>> por curso, quienes están hoy en él, empiezan otro día o están en pausa */
    public function inside(): array;

    /** @return list<string> los cursos que esa persona está probando */
    public function tried(string $studentId): array;

    /** @return array<string, int> cuántas personas prueban hoy cada curso */
    public function trying(): array;

    /** Sale del curso; su avance se guarda por si vuelve. */
    public function remove(string $courseId, string $studentId): void;

    /**
     * Lo que se puede contar de un curso publicado a quien todavía no está en él: nada de su contenido.
     *
     * @param  list<string>|null  $courseIds  null: todos los publicados
     * @param  bool  $covers  sin ellas, «cover» va vacío
     * @param  bool  $open  para la página que se ve sin cuenta: las fotos de las portadas se piden ahí
     * @return array<string, array{id: string, title: string, summary: string|null, cover: array<string, mixed>|null, drawing: string|null, world: int|null, sections: list<array{title: string, items: int}>, category: string|null, difficulty: string|null, goals: string|null, mode: string|null, hours: int|null, starts_on: string|null, over: bool}> over: terminó o se archivó
     */
    public function brochure(?array $courseIds = null, bool $covers = false, bool $open = false): array;

    /**
     * Los módulos de un curso, en su orden y sin los ocultos. content: tiene algo que estudiar.
     *
     * @return array{draft: list<array{id: string, title: string, content: bool}>, published: list<array{id: string, title: string, content: bool}>}
     */
    public function modules(string $courseId): array;
}
