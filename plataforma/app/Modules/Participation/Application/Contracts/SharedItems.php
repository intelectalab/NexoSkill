<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application\Contracts;

use Carbon\CarbonImmutable;
use Illuminate\Validation\ValidationException;

/** Foro, muro, elección, encuesta, glosario, video, clase y partida en vivo, para armar el curso y publicarlo. Quien llama ya comprobó que puede editarlo. */
interface SharedItems
{
    /**
     * @param  list<string>  $ids
     * @return array<string, array<string, mixed>> por elemento
     */
    public function load(string $courseId, array $ids): array;

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ValidationException con los campos en «shared.…»
     */
    public function save(string $courseId, string $itemId, string $type, array $data): void;

    /** Cambia la hora de una clase en vivo. Devuelve la que tenía. */
    public function moveClass(string $itemId, CarbonImmutable $to): string;

    /**
     * ¿Algún alumno ya participó en uno de estos?
     *
     * @param  list<string>  $ids
     */
    public function hasWork(array $ids): bool;

    /**
     * Deja la base como dice lo que se publica y devuelve lo que va en la foto. Nunca una clave ni el enlace de una clase.
     *
     * @param  array<string, array{type: string, title: string, settings: array<string, mixed>}>  $items
     * @return array{content: array<string, array<string, mixed>>, problems: array<string, string>} por elemento; «problems»: por qué no se puede mostrar como está
     */
    public function publish(string $courseId, array $items): array;
}
