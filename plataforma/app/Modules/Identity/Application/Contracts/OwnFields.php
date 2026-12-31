<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application\Contracts;

/**
 * Los datos que cada institución agrega a sus personas (PERSON) y a sus interesados (LEAD). El mismo mecanismo para los dos.
 *
 * @phpstan-type Field array{id: string, name: string, kind: 'TEXT'|'NUMBER'|'DATE'|'CHOICE', choices: list<string>, required: bool, seen: bool, recommends: bool, links: list<array{choice: string, category: string}>}
 */
interface OwnFields
{
    /** @return list<Field> */
    public function all(string $about): array;

    /**
     * Limpia lo que llegó en `own` (id del campo => valor). Lo que no viene se deja como estaba, salvo al crear.
     *
     * @return array{array<string, string|null>, array<string, string>} valores limpios y, por `own.{id}`, qué corregir
     */
    public function check(string $about, mixed $sent, bool $creating): array;

    /** @param array<string, array<string, string|null>> $values por persona o interesado; null borra el dato */
    public function save(string $about, array $values): void;

    /**
     * @param  list<string>  $ids
     * @return array<string, array<string, string>> por persona o interesado: id del campo => valor
     */
    public function of(string $about, array $ids): array;

    /**
     * Las personas que cumplen con esos datos. Null: no se pidió ninguno.
     *
     * @param  array<array-key, mixed>  $wanted  id del campo => lo que contiene
     * @return list<string>|null
     */
    public function having(array $wanted): ?array;

    /**
     * El dato que dice qué le interesa estudiar a cada quien. Null: la institución no eligió ninguno.
     *
     * @return array{id: string, name: string, choices: list<string>, links: list<array{choice: string, category: string, name: string}>}|null `links`: las categorías de cursos de cada opción
     */
    public function recommending(string $about): ?array;

    /** @return list<array{name: string, value: string, kind: string}> los de quien pregunta, si la institución los dejó a la vista */
    public function mine(): array;
}
