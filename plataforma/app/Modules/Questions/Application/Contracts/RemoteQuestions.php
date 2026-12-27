<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Contracts;

use Closure;

/** Preguntas del banco que se responden dentro de otra plataforma. Las claves y el motor no salen de aquí. */
interface RemoteQuestions
{
    /** @return array{version: string, title: string, kind: string}|null null si no existe, no está publicada o no se corrige sola */
    public function find(string $questionId): ?array;

    /** La versión con la que empieza un intento. Vale aunque la hayan archivado: el cuestionario de allá sigue abierto. */
    public function current(string $questionId): ?string;

    /**
     * @param  Closure(string): string  $link  el enlace con que se ve un archivo
     * @return array{kind: string, prompt: array<string, mixed>}
     */
    public function show(string $versionId, int $seed, Closure $link): array;

    /**
     * Si no se puede corregir en este momento, termina en 503: nunca en cero.
     *
     * @param  array<array-key, mixed>  $response
     * @return array{fraction: float, result: array<string, mixed>}
     */
    public function grade(string $versionId, int $seed, array $response): array;
}
