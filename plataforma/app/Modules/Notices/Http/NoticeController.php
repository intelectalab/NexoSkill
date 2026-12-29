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
            'title' => ['required', 'string', 'max:160'], 'body' => ['required', 'string', 'max:4000'], 'course_id' => ['nullable', 'uuid'], 'audience' => ['required_without:course_id', 'nullable', 'in:ALL,STUDENTS,PARENTS'.($request->filled('course_id') ? '' : ',TEACHERS')],
            'until' => ['nullable', 'date', 'after:now'], 'email' => ['required', 'boolean'], 'needs_ack' => ['boolean'], 'popup' => ['boolean'], 'spoken' => ['nullable', 'string', 'max:80'],
        ], ['spoken.*' => 'Lo que se lee a los niños va en hasta 80 letras.', 'title.*' => 'Escribe un título, en hasta 160 letras.', 'body.*' => 'Escribe el anuncio, en hasta 4000 letras.', 'course_id.*' => 'Elige un curso.', 'audience.*' => 'Elige para quién es.', 'until.*' => 'Elige una fecha que todavía no pase.']);
        $this->announcements->publish(trim($request->string('title')->value()), trim($request->string('body')->value()), $request->string('audience')->value() ?: ($request->filled('course_id') ? 'STUDENTS' : 'ALL'), $request->string('course_id')->value() ?: null,
            $request->string('until')->value() ?: null, $request->boolean('email'), $request->boolean('needs_ack'), trim($request->string('spoken')->value()) ?: null, $request->boolean('popup'));

        return new JsonResponse(['data' => $this->announcements->list()], 201);
    }

    public function entering(): JsonResponse
    {
        return new JsonResponse(['data' => $this->announcements->entering()]);
    }

    public function close(string $announcement): JsonResponse
    {
        $this->announcements->close($announcement);

        return new JsonResponse(null, 204);
    }

    public function acknowledge(string $announcement): JsonResponse
    {
        $this->announcements->acknowledge($announcement);

        return $this->announcements();
    }

    public function missing(string $announcement): JsonResponse
    {
        return new JsonResponse(['data' => $this->announcements->missing($announcement)]);
    }

    public function remind(string $announcement): JsonResponse
    {
        $this->announcements->remind($announcement);

        return $this->missing($announcement);
    }

    public function spoken(): JsonResponse
    {
        $all = $this->announcements->spoken();

        return new JsonResponse(['data' => array_map(fn (string $id): array => ['id' => $id, 'text' => $all[$id]], array_keys($all))]);
    }

    public function remove(string $announcement): JsonResponse
    {
        $this->announcements->remove($announcement);

        return $this->announcements();
    }
}
