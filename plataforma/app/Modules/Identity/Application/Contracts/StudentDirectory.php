<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application\Contracts;

use Illuminate\Database\Query\Builder;

/** Alumnos de la institución, para matricularlos y mostrarlos fuera de Identity. */
interface StudentDirectory
{
    /**
     * @param  list<string>  $identifiers  correos o códigos, como los escribió alguien
     * @return array<string, string|null> por identificador, la persona o null si no hay un alumno así
     */
    public function findStudents(array $identifiers): array;

    /**
     * Solo los que son personas de esta institución con ese rol.
     *
     * @param  list<string>  $ids
     * @return list<string>
     */
    public function only(array $ids, string $role = 'STUDENT'): array;

    /**
     * @param  list<string>  $ids
     * @return array<string, array{first_name: string, last_name: string, email: string|null, code: string|null}>
     */
    public function describe(array $ids): array;

    /** @return list<array{id: string, first_name: string, last_name: string, email: string|null, code: string|null}> */
    public function search(string $text, string $role = 'STUDENT', int $limit = 20): array;

    /** Cuántas personas cumplen esa misma búsqueda, sin tope. */
    public function countFound(string $text, string $role = 'STUDENT'): int;

    /**
     * Deja solo las filas de esas personas, dentro de la misma consulta: no hay tope que deje a nadie fuera. Cada palabra puede
     * estar en el nombre, el apellido, el correo, el código o el documento.
     *
     * @param  string  $column  la que tiene su id; la escribe el código, nunca quien busca
     */
    public function named(Builder $query, string $column, string $text): Builder;

    /** El nombre en minúsculas de quien está en esa columna, para ordenar por él. */
    public function nameSql(string $column): string;

    /** @return list<string> las personas con ese rol que no están suspendidas */
    public function withRole(string $role): array;

    /** @return list<string> los administradores cuyo rol permite eso y que no están suspendidos */
    public function administratorsWho(string $permission): array;

    /**
     * Quienes pueden recibir un correo: con su cuenta en uso y, si son menores, con autorización.
     *
     * @param  list<string>  $ids
     * @return array<string, array{name: string, email: string}>
     */
    public function reachable(array $ids): array;

    /**
     * Cuándo se vio a cada quien por última vez.
     *
     * @param  list<string>  $ids
     * @return array<string, string|null> null: nunca entró
     */
    public function lastSeen(array $ids): array;

    /** Los años cumplidos. Null: no se sabe cuándo nació. */
    public function age(string $id): ?int;

    /** Cuántos tienen su correo de invitación y todavía no entraron. */
    public function invited(): int;

    /**
     * Cuánta gente entra por día de la semana y tramo de dos horas, desde las 7. Un alumno cuenta una vez por tramo de cada día.
     *
     * @param  list<string>  $ids
     * @return list<array{weekday: int, slot: int, visits: int}> lunes es 1; el tramo -1 junta de 23:00 a 6:59
     */
    public function visits(array $ids, int $days): array;
}
