<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Http;

use App\Modules\Agenda\Application\Attendance;
use App\Modules\Agenda\Application\Excuses;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final readonly class AttendanceController
{
    public function __construct(private Attendance $attendance, private CurrentPerson $person, private Excuses $excuses) {}

    public function index(string $course): JsonResponse
    {
        return new JsonResponse(['data' => $this->attendance->ofCourse($course)]);
    }

    public function blank(Request $request, string $course): JsonResponse
    {
        $request->validate(['class' => ['nullable', 'uuid']]);

        return new JsonResponse(['data' => $this->attendance->blank($course, $request->string('class')->value() ?: null)]);
    }

    public function show(string $sheet): JsonResponse
    {
        return new JsonResponse(['data' => $this->attendance->sheet($sheet)]);
    }

    public function save(Request $request, string $course): JsonResponse
    {
        $request->validate([
            'id' => ['nullable', 'uuid'], 'date' => ['required', 'date_format:Y-m-d'], 'title' => ['nullable', 'string', 'max:120'], 'item_id' => ['nullable', 'uuid'],
            // En una sesión con hora, puede que todavía no haya marcado nadie
            'marks' => [$request->filled('id') ? 'present' : 'required', 'array', 'max:2000'], 'marks.*.student_id' => ['required', 'uuid', 'distinct'], 'marks.*.status' => ['required', 'in:PRESENT,LATE,ABSENT,EXCUSED'],
            'marks.*.reason' => ['nullable', 'required_if:marks.*.status,EXCUSED', 'string', 'max:200'],
        ], ['date.*' => 'Elige el día.', 'title.*' => 'Hasta 120 letras.', 'marks.*.reason.*' => 'Escribe el motivo de la falta justificada, en hasta 200 letras.', 'marks.required' => 'Este curso todavía no tiene alumnos.', 'marks.*' => 'Marca a cada alumno.']);
        /** @var list<array{student_id: string, status: string, reason?: string|null}> $marks */
        $marks = $request->input('marks');
        $this->attendance->save($course, $request->string('id')->value() ?: null, $request->string('date')->value(), trim($request->string('title')->value()) ?: null, $request->string('item_id')->value() ?: null,
            array_map(fn (array $m): array => ['student_id' => $m['student_id'], 'status' => $m['status'], 'reason' => trim($m['reason'] ?? '') ?: null], $marks));

        return $this->index($course);
    }

    public function destroy(string $sheet): JsonResponse
    {
        return $this->index($this->attendance->remove($sheet));
    }

    public function decide(Request $request, string $sheet, string $student): JsonResponse
    {
        $request->validate(['accept' => ['required', 'boolean']]);

        return $this->index($this->excuses->decide($sheet, $student, $request->boolean('accept')));
    }

    public function mine(string $course): JsonResponse
    {
        return new JsonResponse(['data' => $this->attendance->mine($this->person->id(), $course)]);
    }
}
