<?php

declare(strict_types=1);

namespace App\Modules\Participation\Http;

use App\Modules\Participation\Application\Comments;
use App\Modules\Participation\Application\Room;
use App\Modules\Participation\Application\Rooms;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final readonly class CommentController
{
    public function __construct(private Rooms $rooms, private Comments $comments) {}

    public function index(string $course, string $item, ?string $post = null): JsonResponse
    {
        return new JsonResponse(['data' => $this->comments->show($this->room($course, $item, $post), $post)]);
    }

    public function store(Request $request, string $course, string $item, ?string $post = null): JsonResponse
    {
        $room = $this->room($course, $item, $post);
        $data = $request->validate(['key' => ['required', 'uuid'], 'body' => ['required', 'string', 'max:2000']], ['body.*' => 'Escribe tu comentario, de hasta 2000 letras.']);
        $this->rooms->countPost($room);
        $this->comments->add($room, $post, $data['key'], trim($data['body']));

        return new JsonResponse(['data' => $this->comments->show($room, $post)], 201);
    }

    public function destroy(string $course, string $item, string $comment): JsonResponse
    {
        return $this->remove($course, $item, null, $comment);
    }

    public function destroyInWall(string $course, string $item, string $post, string $comment): JsonResponse
    {
        return $this->remove($course, $item, $post, $comment);
    }

    private function remove(string $course, string $item, ?string $post, string $comment): JsonResponse
    {
        $room = $this->room($course, $item, $post);
        $this->comments->delete($room, $post, $comment);

        return new JsonResponse(['data' => $this->comments->show($room, $post)]);
    }

    /** Los de una publicación dependen de su muro; los de un elemento, de que el docente los permita. */
    private function room(string $course, string $item, ?string $post): Room
    {
        if ($post === null) {
            return $this->rooms->commented($course, $item);
        }
        $room = $this->rooms->enter($course, $item, 'WALL');
        abort_unless($room->content['comments'] ?? false, 404);

        return $room;
    }
}
