<?php

declare(strict_types=1);

namespace App\Modules\Files\Application\Contracts;

use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

/** Las imágenes y los archivos que van dentro de un texto. El texto solo guarda su identificador. */
interface TextFiles
{
    /** El propósito de los de una institución. */
    public const string PURPOSE = 'text';

    /**
     * Entrega uno de la institución de esta petición. Quien llama ya comprobó que esa persona puede leerlo.
     * Nulo si no existe o no es de un texto.
     */
    public function open(string $fileId): ?Response;

    /** ¿Es de un texto de la institución de esta petición? */
    public function has(string $fileId): bool;

    /**
     * Estas imágenes van en un correo: quien lo abre no ingresó, así que desde ahora se ven con solo tener su dirección.
     *
     * @param  list<string>  $fileIds
     */
    public function share(array $fileIds): void;

    /** Copia una imagen de otro sitio y devuelve su identificador. Null si no se pudo: nunca detiene lo que se estaba haciendo. */
    public function bring(string $url): ?string;

    /**
     * Guarda uno del equipo de NexoSkill, que no es de ninguna institución: para su blog y sus respuestas.
     *
     * @param  'image'|'file'|'audio'  $kind
     * @return array{id: string, name: string, status: string}
     *
     * @throws ValidationException en el campo «file»
     */
    public function storeForSite(UploadedFile $upload, string $kind): array;

    /** Lo ve cualquiera que tenga su dirección, que no se puede adivinar. */
    public function openFromSite(string $id): ?Response;
}
