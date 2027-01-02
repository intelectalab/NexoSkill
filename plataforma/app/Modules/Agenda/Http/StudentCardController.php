<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Http;

use App\Modules\Agenda\Application\ScanCard;
use App\Modules\Agenda\Application\StudentCards;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;

/** Los carnés los hace la administración; los lee quien pasa lista. */
final readonly class StudentCardController
{
    /** Por minuto y por persona: dos alumnos por segundo. */
    private const int READS = 120;

    public function __construct(private StudentCards $cards, private ScanCard $scan, private CurrentPerson $person) {}

    public function prepare(Request $request): JsonResponse
    {
        $request->validate([
            'group_id' => ['nullable', 'uuid'], 'course_id' => ['nullable', 'uuid'],
            'student_ids' => ['required_without_all:group_id,course_id', 'array', 'min:1', 'max:500'], 'student_ids.*' => ['uuid'],
            'page' => ['nullable', 'integer', 'min:1', 'max:1000'], 'again' => ['boolean', 'prohibits:group_id,course_id'],
        ], ['student_ids.*' => 'Elige una sección, un curso o a quiénes.']);
        /** @var list<string> $students */
        $students = $request->input('student_ids', []);
        ['cards' => $cards, 'total' => $total] = $this->cards->prepare($request->string('group_id')->value() ?: null, $request->string('course_id')->value() ?: null, $students, $request->integer('page', 1), $request->boolean('again'));

        return new JsonResponse(['data' => $cards, 'total' => $total]);
    }

    public function renew(Request $request, string $card): JsonResponse
    {
        $request->validate(['days' => ['required', 'integer', 'in:0,7']]);

        return new JsonResponse(['data' => $this->cards->renew($card, $request->integer('days'))]);
    }

    public function revoke(string $card): JsonResponse
    {
        return new JsonResponse(['data' => $this->cards->revoke($card)]);
    }

    public function scan(Request $request): JsonResponse
    {
        $request->validate(['code' => ['required', 'string', 'max:300']], ['code.*' => 'Escribe el código del carné.']);
        if (RateLimiter::hit("card-reads|{$this->person->id()}", 60) > self::READS) {
            return new JsonResponse(['code' => 'TOO_MANY', 'message' => 'Van muy rápido. Espera un minuto y sigue.'], 429);
        }

        return new JsonResponse(['data' => $this->scan->read(StudentCards::code($request->string('code')->value()))]);
    }
}
