<?php

declare(strict_types=1);

namespace App\Modules\Ai\Http;

use App\Modules\Ai\Application\StaffChat;
use App\Modules\Ai\Application\StudentChat;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** La conversación con la IA sobre un curso: una para quien estudia y otra para quien enseña. */
final readonly class ChatController
{
    public const int LONGEST = 1000;

    public function __construct(private StudentChat $students, private StaffChat $staff, private CurrentPerson $me) {}

    public function open(string $course): JsonResponse
    {
        return new JsonResponse(['data' => $this->students->open($this->me->id(), $course)]);
    }

    public function ask(Request $request, string $course): JsonResponse
    {
        [$key, $message] = $this->read($request);

        return new JsonResponse(['data' => $this->students->ask($this->me->id(), $course, $key, $message)], 201);
    }

    public function forget(string $course): JsonResponse
    {
        $this->students->forget($this->me->id(), $course);

        return new JsonResponse(null, 204);
    }

    public function openStaff(string $course): JsonResponse
    {
        return new JsonResponse(['data' => $this->staff->open($course)]);
    }

    public function askStaff(Request $request, string $course): JsonResponse
    {
        [$key, $message] = $this->read($request);

        return new JsonResponse(['data' => $this->staff->ask($course, $key, $message)], 201);
    }

    public function forgetStaff(string $course): JsonResponse
    {
        $this->staff->forget($course);

        return new JsonResponse(null, 204);
    }

    /** @return array{string, string} */
    private function read(Request $request): array
    {
        $request->validate(['key' => ['required', 'uuid'], 'message' => ['required', 'string', 'max:'.self::LONGEST]], ['message.required' => 'Escribe tu mensaje.', 'message.*' => 'Escribe hasta '.number_format(self::LONGEST).' letras.']);

        return [$request->string('key')->value(), $request->string('message')->trim()->value()];
    }
}
