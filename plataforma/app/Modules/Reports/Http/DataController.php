<?php

declare(strict_types=1);

namespace App\Modules\Reports\Http;

use App\Modules\Reports\Application\DataExport;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** «Descargar mis datos». */
final readonly class DataController
{
    public function __invoke(DataExport $export): BinaryFileResponse
    {
        $path = (string) tempnam(sys_get_temp_dir(), 'datos');
        $export->write($path);

        return response()->download($path, 'datos-de-la-institucion.xlsx')->deleteFileAfterSend();
    }
}
