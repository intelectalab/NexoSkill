<?php

declare(strict_types=1);

namespace App\Modules\Scorm\Application\Contracts;

use Illuminate\Validation\ValidationException;

/** Los paquetes SCORM, para armar el curso y publicarlo. Quien llama ya comprobó que puede editarlo. */
interface ScormItems
{
    /** ¿Este servidor tiene dónde mostrarlos? */
    public function offered(): bool;

    /**
     * @param  list<string>  $ids
     * @return array<string, array<string, mixed>> por elemento
     */
    public function load(array $ids): array;

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ValidationException con los campos en «scorm.…»
     */
    public function save(string $courseId, string $itemId, array $data): void;

    /**
     * ¿Algún alumno ya empezó uno de estos?
     *
     * @param  list<string>  $ids
     */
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
}
