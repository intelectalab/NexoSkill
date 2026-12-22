<?php

declare(strict_types=1);

namespace App\Modules\Participation\Http;

use App\Modules\Participation\Application\Glossary;
use App\Modules\Participation\Application\Rooms;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final readonly class GlossaryController
{
    public function __construct(private Rooms $rooms, private Glossary $glossary) {}

    public function index(string $course, string $item): JsonResponse
    {
        return new JsonResponse(['data' => $this->glossary->show($this->rooms->enter($course, $item, 'GLOSSARY'))]);
    }

    public function store(Request $request, string $course, string $item): Response
    {
        $room = $this->rooms->enter($course, $item, 'GLOSSARY');
        $data = $request->validate(['key' => ['required', 'uuid'], 'term' => ['required', 'string', 'max:120'], 'meaning' => ['required', 'string', 'max:2000']],
            ['term.*' => 'Escribe la palabra, de hasta 120 letras.', 'meaning.*' => 'Escribe qué significa, en hasta 2000 letras.']);
        $this->rooms->countPost($room);
        $this->glossary->add($room, $data['key'], $data['term'], $data['meaning']);

        return response()->noContent();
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
