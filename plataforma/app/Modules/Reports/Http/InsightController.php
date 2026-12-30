<?php

declare(strict_types=1);

namespace App\Modules\Reports\Http;

use App\Modules\Reports\Application\CourseInsights;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Qué falló el grupo, cómo salieron las notas y un curso al lado de otro. */
final readonly class InsightController
{
    public function __construct(private CourseInsights $insights) {}

    public function questions(Request $request, string $course): JsonResponse
    {
        return new JsonResponse(['data' => $this->insights->questions($course, Scope::of($request))]);
    }

    public function people(Request $request, string $course, string $question): JsonResponse
    {
        return new JsonResponse(['data' => $this->insights->people($course, $question, Scope::of($request))]);
    }

    public function grades(Request $request, string $course): JsonResponse
    {
        $request->validate(['days' => ['nullable', 'integer', 'in:7,30,90,180']]);

        return new JsonResponse(['data' => $this->insights->grades($course, Scope::of($request), $request->integer('days', 90))]);
    }

    public function courses(Request $request): JsonResponse
    {
        $scope = Scope::of($request);
        $data = $this->insights->courses($scope['from'], $scope['to']);

        return new JsonResponse(['data' => [...$data, 'teachers' => (object) $data['teachers']]]);
    }
}
