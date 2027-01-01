<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use App\Modules\Identity\Application\GuestLinks;
use App\Modules\Identity\Infrastructure\GuestBook;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** «Compartir con mis alumnos», en la cuenta personal de un docente. */
final readonly class GuestLinkController
{
    public function __construct(private GuestLinks $links) {}

    public function index(Request $request): JsonResponse
    {
        $request->validate(['course' => ['nullable', 'uuid']]);

        $course = $request->string('course')->value() ?: null;

        return new JsonResponse(['data' => $this->links->all($course), 'total' => $this->links->count($course)]);
    }

    public function show(string $link): JsonResponse
    {
        return new JsonResponse(['data' => $this->links->show($link)]);
    }

    public function store(Request $request): JsonResponse
    {
        $request->validate(['course_id' => ['required', 'uuid'], 'max_guests' => ['required', 'integer', 'between:1,500'], 'closes_on' => ['required', 'date_format:Y-m-d']],
            ['course_id.*' => 'Elige un curso.', 'max_guests.*' => 'Escribe cuántos alumnos pueden entrar, entre 1 y 500.', 'closes_on.*' => 'Elige qué día se cierra.']);
        $id = $this->links->create($request->string('course_id')->value(), $request->integer('max_guests'), $request->string('closes_on')->value(), Authenticate::person($request)->id);

        return new JsonResponse(['data' => $this->links->show($id)], 201);
    }

    public function close(string $link): JsonResponse
    {
        $this->links->close($link);

        return new JsonResponse(['data' => $this->links->show($link)]);
    }

    /** Para que alguien siga en otro equipo. */
    public function code(GuestBook $book, string $link, string $guest): JsonResponse
    {
        return new JsonResponse(['data' => ['code' => $book->newCode($link, $guest) ?? abort(404), 'hours' => GuestBook::CODE_HOURS]]);
    }
}
