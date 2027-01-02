<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Http;

use App\Modules\Agenda\Application\Attendance;
use App\Modules\Agenda\Application\SelfAttendance;
use App\Modules\Agenda\Application\Sessions;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Las sesiones de asistencia con hora y lo que marca el alumno en ellas. */
final readonly class SessionController
{
    public function __construct(private Sessions $sessions, private Attendance $attendance, private SelfAttendance $self, private CurrentPerson $person) {}

    public function blank(string $course): JsonResponse
    {
        return new JsonResponse(['data' => $this->sessions->blank($course)]);
    }

    public function store(Request $request, string $course): JsonResponse
    {
        $session = self::read($request);
        $request->validate(['weeks' => ['nullable', 'integer', 'between:1,30']], ['weeks.*' => 'Entre 1 y 30 semanas.']);
        $this->sessions->plan($course, $session, max(1, $request->integer('weeks', 1)));

        return new JsonResponse(['data' => $this->attendance->ofCourse($course)], 201);
    }

    public function update(Request $request, string $sheet): JsonResponse
    {
        return new JsonResponse(['data' => $this->attendance->ofCourse($this->sessions->change($sheet, self::read($request)))]);
    }

    /** El código del salón, para proyectarlo. Solo para el personal del curso. */
    public function code(string $sheet): JsonResponse
    {
        return new JsonResponse(['data' => $this->attendance->screen($sheet)], 200, ['Cache-Control' => 'no-store']);
    }

    public function open(): JsonResponse
    {
        return new JsonResponse(['data' => $this->self->open($this->person->id())]);
    }

    public function mark(Request $request, string $sheet): JsonResponse
    {
        $request->validate(['code' => ['nullable', 'string', 'max:20']], ['code.*' => 'Escribe el código que se ve en el salón.']);

        return new JsonResponse(['data' => $this->self->mark($this->person->id(), $sheet, $request->string('code')->value())]);
    }

    /** @return array{date: string, start: string, end: string, late: string|null, mode: string, title: string|null, item_id: string|null} */
    private static function read(Request $request): array
    {
        $request->validate([
            'date' => ['required', 'date_format:Y-m-d'], 'start' => ['required', 'date_format:H:i'], 'end' => ['required', 'date_format:H:i'], 'late' => ['nullable', 'date_format:H:i'],
            'mode' => ['required', Rule::in(Sessions::MODES)], 'title' => ['nullable', 'string', 'max:120'], 'item_id' => ['nullable', 'required_if:mode,LIVE', 'uuid'],
        ], ['date.*' => 'Elige el día.', 'start.*' => 'Escribe la hora.', 'end.*' => 'Escribe la hora.', 'late.*' => 'Escribe la hora, o déjala vacía.', 'mode.*' => 'Elige cómo se marca.', 'title.*' => 'Hasta 120 letras.', 'item_id.*' => 'Elige la clase en vivo.']);
        $text = fn (string $key): ?string => trim($request->string($key)->value()) ?: null;

        return ['date' => (string) $text('date'), 'start' => (string) $text('start'), 'end' => (string) $text('end'), 'late' => $text('late'), 'mode' => (string) $text('mode'), 'title' => $text('title'), 'item_id' => $text('item_id')];
    }
}
