<?php

declare(strict_types=1);

namespace App\Modules\Participation\Http;

use App\Modules\Participation\Application\PostFiles;
use App\Modules\Participation\Application\Rooms;
use App\Modules\Participation\Application\Wall;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final readonly class WallController
{
    public function __construct(private Rooms $rooms, private Wall $wall, private PostFiles $files) {}

    public function index(Request $request, string $course, string $item): JsonResponse
    {
        return new JsonResponse(['data' => $this->wall->show($this->rooms->enter($course, $item, 'WALL'), max(1, $request->integer('page', 1)))]);
    }

    public function store(Request $request, string $course, string $item): Response
    {
        $room = $this->rooms->enter($course, $item, 'WALL');
        $data = $request->validate(['key' => ['required', 'uuid'], 'body' => ['required_without:file_ids', 'nullable', 'string', 'max:5000'], 'column_id' => ['nullable', 'uuid'], ...PostFiles::RULES],
            ['body.required_without' => 'Escribe algo o agrega una foto.', 'body.*' => 'Hasta 5000 letras.', 'file_ids.*' => 'Puedes adjuntar hasta 10 archivos.']);
        $this->rooms->countPost($room);
        $this->wall->post($room, $data['key'], $data['body'] ?? '', $data['file_ids'] ?? [], $data['column_id'] ?? null);

        return response()->noContent();
    }

    public function upload(Request $request, string $course, string $item): JsonResponse
    {
        $room = $this->rooms->enter($course, $item, 'WALL');
        abort_if(Wall::accepts($room) === 'TEXT', 404);

        return new JsonResponse(['data' => $this->files->receive($room, $request, Wall::accepts($room) === 'PHOTOS')], 201);
    }

    public function destroy(string $course, string $item, string $post): Response
    {
        $this->wall->delete($this->rooms->enter($course, $item, 'WALL'), $post);

        return response()->noContent();
    }

    public function approve(string $course, string $item, string $post): Response
    {
        $this->wall->approve($this->rooms->enter($course, $item, 'WALL'), $post);

        return response()->noContent();
    }

    public function move(Request $request, string $course, string $item, string $post): Response
    {
        $request->validate(['column_id' => ['required', 'uuid']], ['column_id.*' => 'Elige a qué columna va.']);
        $this->wall->move($this->rooms->enter($course, $item, 'WALL'), $post, $request->string('column_id')->value());

        return response()->noContent();
    }

    public function like(Request $request, string $course, string $item, string $post): Response
    {
        $request->validate(['on' => ['required', 'boolean']]);
        $this->wall->like($this->rooms->enter($course, $item, 'WALL'), $post, $request->boolean('on'));

        return response()->noContent();
    }
}
