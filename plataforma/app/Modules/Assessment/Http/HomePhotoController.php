<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Http;

use App\Modules\Assessment\Application\HomePhotos;
use App\Modules\Identity\Application\Contracts\Guardianship;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;

/** La familia envía la foto de la tarea. Cada petición comprueba el vínculo. */
final readonly class HomePhotoController
{
    public function __construct(private HomePhotos $photos, private Guardianship $family) {}

    public function index(string $student): JsonResponse
    {
        return new JsonResponse(['data' => $this->photos->of($this->family->child($student)['id'])]);
    }

    public function store(Request $request, string $student, string $course, string $item): JsonResponse
    {
        $child = $this->family->child($student)['id'];
        $request->validate(['file' => ['required', 'file']], ['file.*' => 'No se pudo subir la foto. Prueba con otra más liviana.']);
        $file = $request->file('file');
        assert($file instanceof UploadedFile);
        $this->photos->add($child, $course, $item, $file);

        return new JsonResponse(['data' => $this->photos->of($child)]);
    }
}
