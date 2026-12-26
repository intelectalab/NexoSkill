<?php

declare(strict_types=1);

namespace App\Modules\Notices\Http;

use App\Modules\Notices\Application\ReminderRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final readonly class ReminderController
{
    public function __construct(private ReminderRules $rules) {}

    public function show(): JsonResponse
    {
        return new JsonResponse(['data' => $this->rules->show()]);
    }

    public function update(Request $request): JsonResponse
    {
        $request->validate(['hours' => ['required', 'array', 'between:1,4'], 'hours.*' => ['integer', 'distinct', 'in:'.implode(',', ReminderRules::CHOICES)], 'due' => ['required', 'boolean'], 'path' => ['required', 'boolean'], 'teacher' => ['required', 'boolean'], 'week' => ['required', 'boolean']],
            ['hours.*' => 'Elige al menos un momento.']);
        $this->rules->save(array_map(intval(...), array_values((array) $request->input('hours'))), ['due' => $request->boolean('due'), 'path' => $request->boolean('path'), 'teacher' => $request->boolean('teacher'), 'week' => $request->boolean('week')]);

        return $this->show();
    }

    public function course(string $course): JsonResponse
    {
        return new JsonResponse(['data' => ['on' => $this->rules->inCourse($course), 'institution' => $this->rules->show()['due']]]);
    }

    public function turn(Request $request, string $course): JsonResponse
    {
        $request->validate(['on' => ['required', 'boolean']]);
        $this->rules->turn($course, $request->boolean('on'));

        return $this->course($course);
    }
}
