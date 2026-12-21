<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application\Contracts;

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
}
