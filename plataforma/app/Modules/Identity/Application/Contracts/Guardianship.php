<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application\Contracts;

/** A qué alumnos puede mirar la familia que hace la petición. */
interface Guardianship
{
    /** @return list<array{id: string, first_name: string, last_name: string, relationship: string}> los confirmados, por nombre */
    public function children(): array;

    /** Los que la institución todavía no confirma. Solo cuántos: sin confirmar no se dice de quién. */
    public function waiting(): int;

    /**
     * Detiene la petición con 404 si ese alumno no es suyo o su vínculo no está confirmado.
     *
     * @return array{id: string, first_name: string, last_name: string, relationship: string}
     */
    public function child(string $studentId): array;

    /**
     * Las familias confirmadas de esos alumnos, con su cuenta en uso. No comprueba quién pregunta.
     *
     * @param  list<string>|null  $studentIds  null: las de toda la institución
     * @return array<string, list<string>> por familia, cuáles de esos alumnos son suyos
     */
    public function familiesOf(?array $studentIds): array;

    /**
     * Las mismas, menos las que apagaron los avisos de asistencia de ese hijo.
     *
     * @param  list<string>  $studentIds
     * @return array<string, list<string>>
     */
    public function hearing(array $studentIds): array;

    /** ¿Quien pregunta quiere saber si ese hijo llega o falta? */
    public function hears(string $studentId): bool;

    /** Solo cambia el vínculo de quien lo pide: el otro familiar decide por su cuenta. */
    public function hear(string $studentId, bool $on): void;
}
