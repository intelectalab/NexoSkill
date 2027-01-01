<?php

declare(strict_types=1);

namespace App\Modules\Messages\Http;

use App\Modules\Messages\Application\Conversations;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final readonly class MessageController
{
    public function __construct(private Conversations $conversations) {}

    public function index(Request $request): JsonResponse
    {
        $request->validate(['page' => ['integer', 'between:1,100000']]);

        return new JsonResponse($this->conversations->list($request->integer('page', 1), $request->has('page') ? 25 : 100));
    }

    public function contacts(Request $request): JsonResponse
    {
        $request->validate(['q' => ['nullable', 'string', 'max:80']]);

        return new JsonResponse(['data' => $this->conversations->contacts($request->string('q')->value())]);
    }

    public function show(Request $request, string $thread): JsonResponse
    {
        $request->validate(['times' => ['integer', 'between:1,50']]);

        return new JsonResponse(['data' => $this->conversations->open($thread, $request->integer('times', 1))]);
    }

    public function store(Request $request): JsonResponse
    {
        $request->validate(['student_id' => ['required', 'uuid'], 'person_id' => ['nullable', 'uuid'], ...self::BODY], self::TEXTS);
        $id = $this->conversations->start($request->string('student_id')->value(), $request->string('person_id')->value() ?: null, trim($request->string('body')->value()));

        return new JsonResponse(['data' => $this->conversations->open($id)], 201);
    }

    public function reply(Request $request, string $thread): JsonResponse
    {
        $request->validate(self::BODY, self::TEXTS);
        $this->conversations->reply($thread, trim($request->string('body')->value()));

        return $this->show($request, $thread);
    }

    private const array BODY = ['body' => ['required', 'string', 'max:5000']];

    private const array TEXTS = ['body.*' => 'Escribe el mensaje, en hasta 2000 letras.', 'student_id.*' => 'Elige a quién le escribes.', 'person_id.*' => 'Elige a quién le escribes.'];
}
