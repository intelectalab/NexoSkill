<?php

declare(strict_types=1);

namespace App\Modules\Lti\Application\Contracts;

use Illuminate\Validation\ValidationException;

/** Las herramientas externas, para armar el curso y publicarlo. Quien llama ya comprobó que puede editarlo. */
interface ExternalItems
{
    /** ¿La institución registró alguna? */
    public function offered(): bool;

    /**
     * @param  list<string>  $ids
     * @return array<string, array<string, mixed>> por elemento
     */
    public function load(array $ids): array;

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ValidationException con los campos en «external.…»
     */
    public function save(string $itemId, array $data): void;

    /** @param  list<string>  $ids */
    public function hasWork(array $ids): bool;

    /**
     * Lo que va en la foto que se publica.
     *
     * @param  array<string, mixed>  $settings  lo que entrega load()
     * @return array<string, mixed>
     */
    public function snapshot(array $settings): array;

    /**
     * Por qué todavía no se puede publicar, o null.
     *
     * @param  array<string, mixed>  $settings
     */
    public function problem(array $settings): ?string;

    /**
     * La nota que mandó cada herramienta. Quien llama ya decidió de quién se puede ver.
     *
     * @param  list<string>  $items
     * @param  list<string>  $studentIds
     * @return array<string, array<string, array{percent: float|null, state: string}>> por elemento y alumno
     */
    public function grades(array $items, array $studentIds): array;
}
