<?php

declare(strict_types=1);

namespace App\Modules\Family\Http;

use App\Modules\Agenda\Application\Contracts\StudentAttendance;
use App\Modules\Agenda\Application\Contracts\WeeklySchedule;
use App\Modules\Family\Application\ChildOverview;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\Guardianship;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Cada petición comprueba el vínculo: si la institución lo retira, deja de responder en ese momento. */
final readonly class FamilyController
{
    public function __construct(private Guardianship $family, private ChildOverview $overview, private StudentAttendance $absences, private CurrentPerson $person) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => ['children' => $this->family->children(), 'waiting' => $this->family->waiting()]]);
    }

    public function show(string $student): JsonResponse
    {
        return new JsonResponse(['data' => $this->overview->of($this->family->child($student))]);
    }

    public function attendance(string $student): JsonResponse
    {
        return new JsonResponse(['data' => $this->overview->attendance($this->family->child($student)['id'])]);
    }

    public function excuse(Request $request, string $student, string $sheet): JsonResponse
    {
        $request->validate(['reason' => ['required', 'string', 'max:200']], ['reason.*' => 'Escribe el motivo, en hasta 200 letras.']);
        $this->absences->excuse($this->person->id(), $this->family->child($student)['id'], $sheet, trim($request->string('reason')->value()));

        return $this->attendance($student);
    }

    public function schedule(string $student, WeeklySchedule $schedule): JsonResponse
    {
        return new JsonResponse(['data' => $schedule->ofStudent($this->family->child($student)['id'])]);
    }

    public function course(string $student, string $course): JsonResponse
    {
        return new JsonResponse(['data' => $this->overview->course($this->family->child($student)['id'], $course)]);
    }
}
