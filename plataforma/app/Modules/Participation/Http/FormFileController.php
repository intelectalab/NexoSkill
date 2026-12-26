<?php

declare(strict_types=1);

namespace App\Modules\Participation\Http;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Participation\Application\SurveySheet;
use App\Shared\Files\SheetReader;
use App\Shared\Files\UnreadableFile;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Listas que el docente trae de un Excel mientras arma una actividad. No guarda nada: vuelven a su formulario. */
final readonly class FormFileController
{
    public function __construct(private CourseDirectory $courses) {}

    public function survey(Request $request, string $course): JsonResponse
    {
        return $this->read($request, $course, SurveySheet::questions(...));
    }

    public function template(): BinaryFileResponse
    {
        $path = (string) tempnam(sys_get_temp_dir(), 'encuesta');
        SurveySheet::template($path);

        return response()->download($path, 'plantilla-encuesta.xlsx')->deleteFileAfterSend();
    }

    public function glossary(Request $request, string $course): JsonResponse
    {
        return $this->read($request, $course, function (string $path, string $extension): array {
            $words = [];
            foreach (SheetReader::rows($path, $extension) as $number => $cells) {
                [$term, $meaning] = [trim($cells[0] ?? ''), trim($cells[1] ?? '')];
                // Una primera fila con los títulos de las columnas
                if ($term === '' || $meaning === '' || ($words === [] && in_array(SheetReader::plain($term), ['palabra', 'palabras', 'termino', 'concepto'], true))) {
                    continue;
                }
                $words[] = ['term' => mb_substr($term, 0, 120), 'meaning' => mb_substr($meaning, 0, 2000)];
                if (count($words) > 300) {
                    throw new UnreadableFile("Trae hasta 300 palabras a la vez. Esta lista sigue en la fila $number.");
                }
            }

            return $words === [] ? throw new UnreadableFile('No encontramos palabras. Pon la palabra en la primera columna y su significado en la segunda.') : $words;
        });
    }

    /** @param callable(string, string): list<array<string, mixed>> $reader */
    private function read(Request $request, string $course, callable $reader): JsonResponse
    {
        $this->courses->authorize($course);
        $request->validate(['file' => ['required', 'file', 'max:2048', 'extensions:xlsx,csv']], ['file.*' => 'Sube un archivo de Excel (.xlsx) o CSV, de hasta 2 MB.']);
        $file = $request->file('file');
        assert($file instanceof UploadedFile);
        try {
            return new JsonResponse(['data' => $reader($file->getPathname(), mb_strtolower($file->getClientOriginalExtension()))]);
        } catch (UnreadableFile $e) {
            throw ValidationException::withMessages(['file' => $e->getMessage()]);
        }
    }
}
