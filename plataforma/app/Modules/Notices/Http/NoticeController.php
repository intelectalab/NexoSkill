<?php

declare(strict_types=1);

namespace App\Modules\Notices\Http;

use App\Modules\Notices\Application\Announcements;
use App\Modules\Notices\Application\Inbox;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final readonly class NoticeController
{
    public function __construct(private Inbox $inbox, private Announcements $announcements) {}

    public function inbox(): JsonResponse
    {
        return new JsonResponse(['data' => $this->inbox->show()]);
    }

    public function read(Request $request): JsonResponse
    {
        $request->validate(['id' => ['nullable', 'uuid']]);
        $this->inbox->read($request->string('id')->value() ?: null);

        return new JsonResponse(['data' => $this->inbox->show()]);
    }

    public function preferences(): JsonResponse
    {
        return new JsonResponse(['data' => $this->inbox->preferences()]);
    }

    public function prefer(Request $request): JsonResponse
    {
        $request->validate(['email' => ['required', 'boolean'], 'quiet' => ['required', 'boolean']]);
        $this->inbox->prefer($request->boolean('email'), $request->boolean('quiet'));

        return $this->preferences();
    }

    public function announcements(): JsonResponse
    {
        return new JsonResponse(['data' => $this->announcements->list()]);
    }

    public function announce(Request $request): JsonResponse
    {
        $request->validate([
            'title' => ['required', 'string', 'max:160'], 'body' => ['required', 'string', 'max:4000'], 'course_id' => ['nullable', 'uuid'], 'audience' => ['required_without:course_id', 'nullable', 'in:ALL,STUDENTS,TEACHERS,PARENTS'],
            'until' => ['nullable', 'date', 'after:now'], 'email' => ['required', 'boolean'],
        ], ['title.*' => 'Escribe un título, en hasta 160 letras.', 'body.*' => 'Escribe el anuncio, en hasta 4000 letras.', 'course_id.*' => 'Elige un curso.', 'audience.*' => 'Elige para quién es.', 'until.*' => 'Elige una fecha que todavía no pase.']);
        $this->announcements->publish(trim($request->string('title')->value()), trim($request->string('body')->value()), $request->string('audience')->value() ?: 'ALL', $request->string('course_id')->value() ?: null,
            $request->string('until')->value() ?: null, $request->boolean('email'));

        return new JsonResponse(['data' => $this->announcements->list()], 201);
    }

    public function remove(string $announcement): JsonResponse
    {
        $this->announcements->remove($announcement);

        return $this->announcements();
    }
}
