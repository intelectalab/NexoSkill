<?php

declare(strict_types=1);

namespace App\Modules\Questions\Http;

use App\Modules\Questions\Application\Banks;
use App\Modules\Questions\Application\Import\ImportQuestions;
use App\Modules\Questions\Application\Import\QuestionSheet;
use App\Shared\Files\UnreadableFile;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Preguntas que vienen en un archivo de Moodle, Excel o CSV. */
final readonly class ImportController
{
    /** Sin «save» solo dice qué pasaría: el docente lo ve antes de aceptar. */
    public function store(Request $request, string $bank, Banks $banks, ImportQuestions $import): JsonResponse
    {
        $banks->authorize($bank);
        $request->validate([
            'file' => ['required', 'file', 'max:20480', 'extensions:xml,xlsx,csv'],
            'level' => ['required', 'integer', 'between:1,5'],
            'unit' => ['required', 'string', 'max:150'],
            'save' => ['boolean'],
        ], [
            'file.*' => 'Sube un archivo de Moodle (.xml), Excel (.xlsx) o CSV, de hasta 20 MB.',
            'level.*' => 'Elige un nivel del 1 al 5.',
            'unit.*' => 'Escribe la materia o unidad, de hasta 150 letras.',
        ]);
        $file = $request->file('file');
        assert($file instanceof UploadedFile);

        try {
            return new JsonResponse(['data' => $import($bank, $file->getPathname(), mb_strtolower($file->getClientOriginalExtension()),
                $request->integer('level'), $request->string('unit')->squish()->value(), $request->boolean('save'))]);
        } catch (UnreadableFile $e) {
            throw ValidationException::withMessages(['file' => $e->getMessage()]);
        }
    }

    public function template(): BinaryFileResponse
    {
        $path = (string) tempnam(sys_get_temp_dir(), 'plantilla');
        QuestionSheet::template($path);

        return response()->download($path, 'plantilla-preguntas.xlsx')->deleteFileAfterSend();
    }
}
