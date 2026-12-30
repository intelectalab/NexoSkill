<?php

declare(strict_types=1);

namespace App\Modules\Reports\Http;

use App\Modules\Reports\Application\CourseReport;
use App\Modules\Reports\Application\FollowUp;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final readonly class ReportController
{
    public function __construct(private FollowUp $followUp, private CourseReport $report) {}

    public function followUp(Request $request): JsonResponse
    {
        $request->validate(['course' => ['nullable', 'uuid'], 'filter' => ['nullable', 'in:ALL,CALL,AWAY,BEHIND,FAILING'], 'page' => ['nullable', 'integer', 'between:1,1000'], 'student' => ['nullable', 'uuid']]);

        return new JsonResponse(['data' => $this->followUp->show($request->string('course')->value() ?: null, $request->string('filter')->value() ?: 'ALL', max(1, $request->integer('page')), $request->string('student')->value() ?: null, Scope::of($request))]);
    }

    public function course(Request $request, string $course): JsonResponse
    {
        return new JsonResponse(['data' => $this->report->show($course, Scope::of($request))]);
    }

    public function grid(Request $request, string $course): JsonResponse
    {
        return new JsonResponse(['data' => $this->report->grid($course, Scope::of($request))]);
    }

    public function item(Request $request, string $course, string $item): JsonResponse
    {
        return new JsonResponse(['data' => $this->report->item($course, $item, Scope::of($request))]);
    }

    public function find(Request $request): JsonResponse
    {
        $request->validate(['q' => ['required', 'string', 'min:2', 'max:80']]);

        return new JsonResponse(['data' => $this->followUp->find($request->string('q')->trim()->value())]);
    }

    public function remindAll(Request $request): JsonResponse
    {
        $request->validate(['course' => ['nullable', 'uuid'], 'filter' => ['required', 'in:CALL,AWAY,BEHIND,FAILING']]);

        return new JsonResponse(['data' => ['sent' => $this->followUp->remindAll($request->string('course')->value() ?: null, $request->string('filter')->value())]]);
    }

    public function remind(Request $request, string $student): JsonResponse
    {
        $request->validate(['course_id' => ['required', 'uuid']]);
        $this->followUp->remind($request->string('course_id')->value(), $student);

        return new JsonResponse(null, 204);
    }
}
