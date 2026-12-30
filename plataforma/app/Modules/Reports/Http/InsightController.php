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
        return new JsonResponse(['data' => $this->insights->questions($course, self::scope($request))]);
    }

    public function people(Request $request, string $course, string $question): JsonResponse
    {
        return new JsonResponse(['data' => $this->insights->people($course, $question, self::scope($request))]);
    }

    public function grades(Request $request, string $course): JsonResponse
    {
        $request->validate(['days' => ['nullable', 'integer', 'in:7,30,90,180']]);

        return new JsonResponse(['data' => $this->insights->grades($course, self::scope($request), $request->integer('days', 90))]);
    }

    public function courses(Request $request): JsonResponse
    {
        $scope = self::scope($request);
        $data = $this->insights->courses($scope['from'], $scope['to']);

        return new JsonResponse(['data' => [...$data, 'teachers' => (object) $data['teachers']]]);
    }

    /** @return array{group: string|null, from: string|null, to: string|null} */
    private static function scope(Request $request): array
    {
        $request->validate(['group' => ['nullable', 'uuid'], 'from' => ['nullable', 'date_format:Y-m-d'], 'to' => ['nullable', 'date_format:Y-m-d', ...($request->filled('from') ? ['after_or_equal:from'] : [])]],
            ['to.after_or_equal' => 'La última fecha va después de la primera.', 'from.*' => 'Elige una fecha.', 'to.*' => 'Elige una fecha.']);
        $text = fn (string $name): ?string => $request->string($name)->value() ?: null;

        return ['group' => $text('group'), 'from' => $text('from'), 'to' => $text('to')];
    }
}
