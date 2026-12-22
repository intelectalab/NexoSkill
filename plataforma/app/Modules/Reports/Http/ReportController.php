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
        $request->validate(['course' => ['nullable', 'uuid'], 'filter' => ['nullable', 'in:ALL,CALL,AWAY,BEHIND,FAILING'], 'page' => ['nullable', 'integer', 'between:1,1000']]);

        return new JsonResponse(['data' => $this->followUp->show($request->string('course')->value() ?: null, $request->string('filter')->value() ?: 'ALL', max(1, $request->integer('page')))]);
    }

    public function course(string $course): JsonResponse
    {
        return new JsonResponse(['data' => $this->report->show($course)]);
    }

    public function item(string $course, string $item): JsonResponse
    {
        return new JsonResponse(['data' => $this->report->item($course, $item)]);
    }
}
