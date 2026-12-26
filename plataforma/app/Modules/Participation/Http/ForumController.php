<?php

declare(strict_types=1);

namespace App\Modules\Participation\Http;

use App\Modules\Participation\Application\Forum;
use App\Modules\Participation\Application\PostFiles;
use App\Modules\Participation\Application\Rooms;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final readonly class ForumController
{
    private const array BODY = ['required', 'string', 'max:10000'];

    private const array MESSAGES = ['title.*' => 'Escribe un título, de hasta 160 letras.', 'body.*' => 'Escribe tu mensaje, de hasta 10 000 letras.', 'file_ids.*' => 'Puedes adjuntar hasta 10 archivos.'];

    public function __construct(private Rooms $rooms, private Forum $forum, private PostFiles $files) {}

    public function index(Request $request, string $course, string $item): JsonResponse
    {
        return new JsonResponse(['data' => $this->forum->topics($this->rooms->enter($course, $item, 'FORUM'), max(1, $request->integer('page', 1)))]);
    }

    public function show(string $course, string $item, string $topic): JsonResponse
    {
        return new JsonResponse(['data' => $this->forum->topic($this->rooms->enter($course, $item, 'FORUM'), $topic)]);
    }

    public function store(Request $request, string $course, string $item): JsonResponse
    {
        $room = $this->rooms->enter($course, $item, 'FORUM');
        $data = $request->validate(['key' => ['required', 'uuid'], 'title' => ['nullable', 'string', 'max:160'], 'body' => self::BODY, ...PostFiles::RULES], self::MESSAGES);
        $this->rooms->countPost($room);
        $this->forum->start($room, $data['key'], $data['title'] ?? null, $data['body'], $data['file_ids']);

        return new JsonResponse(['data' => $this->forum->topic($room, $data['key'])], 201);
    }

    public function upload(Request $request, string $course, string $item): JsonResponse
    {
        $room = $this->rooms->enter($course, $item, 'FORUM');
        abort_unless($room->staff || $room->content['attach'], 403);

        return new JsonResponse(['data' => $this->files->receive($room, $request)], 201);
    }

    public function update(Request $request, string $course, string $item, string $topic): JsonResponse
    {
        $room = $this->rooms->enter($course, $item, 'FORUM');
        $data = $request->validate(['title' => ['nullable', 'string', 'max:160'], 'body' => self::BODY], self::MESSAGES);
        $this->forum->edit($room, $topic, null, $data['body'], $data['title'] ?? null);

        return new JsonResponse(['data' => $this->forum->topic($room, $topic)]);
    }

    public function reply(Request $request, string $course, string $item, string $topic): JsonResponse
    {
        $room = $this->rooms->enter($course, $item, 'FORUM');
        $data = $request->validate(['key' => ['required', 'uuid'], 'body' => self::BODY], self::MESSAGES);
        $this->rooms->countPost($room);
        $this->forum->reply($room, $topic, $data['key'], $data['body']);

        return new JsonResponse(['data' => $this->forum->topic($room, $topic)], 201);
    }

    public function updateReply(Request $request, string $course, string $item, string $topic, string $reply): JsonResponse
    {
        $room = $this->rooms->enter($course, $item, 'FORUM');
        $this->forum->edit($room, $topic, $reply, $request->validate(['body' => self::BODY], self::MESSAGES)['body'], null);

        return new JsonResponse(['data' => $this->forum->topic($room, $topic)]);
    }

    public function moderate(Request $request, string $course, string $item, string $topic): JsonResponse
    {
        return $this->state($request, $course, $item, $topic, null);
    }

    public function moderateReply(Request $request, string $course, string $item, string $topic, string $reply): JsonResponse
    {
        return $this->state($request, $course, $item, $topic, $reply);
    }

    public function like(Request $request, string $course, string $item, string $topic): JsonResponse
    {
        $room = $this->rooms->enter($course, $item, 'FORUM');
        $request->validate(['on' => ['required', 'boolean']]);
        $this->forum->like($room, $topic, $request->boolean('on'));

        return new JsonResponse(['data' => $this->forum->topic($room, $topic)]);
    }

    public function solve(Request $request, string $course, string $item, string $topic): JsonResponse
    {
        $room = $this->rooms->enter($course, $item, 'FORUM');
        $data = $request->validate(['reply' => ['present', 'nullable', 'uuid']]);
        $this->forum->solve($room, $topic, $data['reply']);

        return new JsonResponse(['data' => $this->forum->topic($room, $topic)]);
    }

    private function state(Request $request, string $course, string $item, string $topic, ?string $reply): JsonResponse
    {
        $room = $this->rooms->enter($course, $item, 'FORUM');
        /** @var array{pinned?: bool, locked?: bool, hidden?: bool} $state */
        $state = array_map(boolval(...), $request->validate(['pinned' => ['boolean'], 'locked' => ['boolean'], 'hidden' => ['boolean']]));
        $this->forum->moderate($room, $topic, $reply, $state);

        return new JsonResponse(['data' => $this->forum->topic($room, $topic)]);
    }
}
