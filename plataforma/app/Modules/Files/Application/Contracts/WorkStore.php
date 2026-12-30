<?php

declare(strict_types=1);

namespace App\Modules\Files\Application\Contracts;

use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;

/** Los archivos con los que un alumno entrega una tarea. */
interface WorkStore
{
    public const string WORK = 'task_work';

    /** La constancia de un pago. */
    public const string RECEIPT = 'payment_receipt';

    /**
     * Guarda un archivo de quien hace la petición. Las fotos se rehacen, sin su ubicación ni otros datos ocultos;
     * lo demás va al antivirus.
     *
     * @param  list<string>  $types  PDF, IMAGE, WORD, EXCEL, ZIP
     * @return array{id: string, name: string, size: int, mime: string, status: string}
     *
     * @throws ValidationException en el campo «file»
     */
    public function storeWork(UploadedFile $upload, array $types, int $maxMegabytes, string $purpose = self::WORK): array;

    /**
     * De esos archivos, los que subió esa persona para una tarea y no tienen virus.
     *
     * @param  list<string>  $ids
     * @return list<string>
     */
    public function ownWork(array $ids, string $personId, string $purpose = self::WORK): array;
}
