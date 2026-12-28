<?php

declare(strict_types=1);

namespace App\Modules\Questions\Http;

use App\Modules\Questions\Application\Banks;
use App\Modules\Questions\Application\Import\Readings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Http\UploadedFile;

/** Los archivos de preguntas que se leen en segundo plano, y cómo van. */
final readonly class ReadingController
{
    public function __construct(private Banks $banks, private Readings $readings) {}

    public function store(Request $request, string $bank): JsonResponse
    {
        $this->banks->authorize($bank);
        $request->validate([
            'file' => ImportController::FILE, 'batch' => ['required', 'uuid'], 'size' => ['required', 'integer', 'between:1,50'],
        ], ['file.*' => ImportController::WHICH, 'size.*' => 'Sube hasta 50 archivos a la vez.']);
        $file = $request->file('file');
        $file instanceof UploadedFile || abort(422);

        return new JsonResponse(['data' => ['id' => $this->readings->add($bank, $file, $request->string('batch')->value(), $request->integer('size'))]], 201);
    }

    public function index(string $bank): JsonResponse
    {
        $this->banks->authorize($bank);
        $all = $this->readings->of($bank);
        $this->readings->seen($bank);

        return new JsonResponse(['data' => $all]);
    }

    public function show(string $bank, string $reading): Response
    {
        $this->banks->authorize($bank);

        return new Response('{"data":'.$this->readings->result($reading).'}', 200, ['Content-Type' => 'application/json']);
    }

    /** Para leerlo con IA si el docente acepta el costo, aunque haya salido de la página. */
    public function file(string $bank, string $reading): Response
    {
        $this->banks->authorize($bank);

        return new Response($this->readings->file($bank, $reading)['bytes'], 200, ['Content-Type' => 'application/octet-stream', 'Content-Disposition' => 'attachment; filename="archivo"', 'X-Content-Type-Options' => 'nosniff']);
    }

    public function destroy(Request $request, string $bank): Response
    {
        $this->banks->authorize($bank);
        $request->validate(['ids' => ['required', 'array', 'list', 'max:200'], 'ids.*' => ['uuid']]);
        $this->readings->forget($bank, array_values(array_map(strval(...), (array) $request->input('ids'))));

        return response()->noContent();
    }
}
