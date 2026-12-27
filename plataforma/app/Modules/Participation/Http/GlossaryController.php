<?php

declare(strict_types=1);

namespace App\Modules\Participation\Http;

use App\Modules\Participation\Application\Glossary;
use App\Modules\Participation\Application\PostFiles;
use App\Modules\Participation\Application\Rooms;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final readonly class GlossaryController
{
    public function __construct(private Rooms $rooms, private Glossary $glossary, private PostFiles $files) {}

    public function index(string $course, string $item): JsonResponse
    {
        return new JsonResponse(['data' => $this->glossary->show($this->rooms->enter($course, $item, 'GLOSSARY'))]);
    }

    public function store(Request $request, string $course, string $item): Response
    {
        $room = $this->rooms->enter($course, $item, 'GLOSSARY');
        $data = $request->validate(['key' => ['required', 'uuid'], 'term' => ['required', 'string', 'max:120'], 'meaning' => ['required', 'string', 'max:2000'], 'category' => ['nullable', 'string', 'max:60'], 'image_id' => ['nullable', 'uuid']],
            ['term.*' => 'Escribe la palabra, de hasta 120 letras.', 'meaning.*' => 'Escribe qué significa, en hasta 2000 letras.']);
        $this->rooms->countPost($room);
        $this->glossary->add($room, $data['key'], $data['term'], $data['meaning'], $data['category'] ?? null, $data['image_id'] ?? null);

        return response()->noContent();
    }

    /** La imagen de una palabra. */
    public function upload(Request $request, string $course, string $item): JsonResponse
    {
        $room = $this->rooms->enter($course, $item, 'GLOSSARY');
        abort_unless($room->staff || $room->content['learners_add'], 403, 'En este glosario solo agrega palabras tu docente.');

        return new JsonResponse(['data' => $this->files->receive($room, $request, onlyPhotos: true)], 201);
    }

    public function destroy(string $course, string $item, string $entry): Response
    {
        $this->glossary->delete($this->rooms->enter($course, $item, 'GLOSSARY'), $entry);

        return response()->noContent();
    }

    public function approve(string $course, string $item, string $entry): Response
    {
        $this->glossary->approve($this->rooms->enter($course, $item, 'GLOSSARY'), $entry);

        return response()->noContent();
    }
}
