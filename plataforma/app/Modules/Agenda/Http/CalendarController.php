<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Http;

use App\Modules\Agenda\Application\Calendar;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

final readonly class CalendarController
{
    private const int MAX_DAYS = 62;

    public function __construct(private Calendar $calendar) {}

    public function index(Request $request): JsonResponse
    {
        $request->validate(['from' => ['required', 'date'], 'to' => ['required', 'date', 'after:from']], ['*.*' => 'Elige las fechas.']);
        [$from, $to] = [CarbonImmutable::parse($request->string('from')->value()), CarbonImmutable::parse($request->string('to')->value())];
        if ($from->diffInDays($to) > self::MAX_DAYS) {
            throw ValidationException::withMessages(['to' => 'Pide hasta '.self::MAX_DAYS.' días.']);
        }

        return new JsonResponse(['data' => $this->calendar->between($from, $to)]);
    }

    public function store(Request $request): JsonResponse
    {
        return $this->save($request, null, 201);
    }

    public function update(Request $request, string $event): JsonResponse
    {
        return $this->save($request, $event, 200);
    }

    public function destroy(string $event): JsonResponse
    {
        $this->calendar->remove($event);

        return new JsonResponse(null, 204);
    }

    private function save(Request $request, ?string $id, int $status): JsonResponse
    {
        $request->validate([
            'title' => ['required', 'string', 'max:160'], 'starts_at' => ['required', 'date'], 'minutes' => ['required', 'integer', 'between:5,1440'], 'url' => ['nullable', 'string', 'max:2000', 'regex:#^https://\S+$#'],
            'audience' => ['required', 'in:PERSONAL,COURSE,STAFF,ALL'], 'course_id' => ['required_if:audience,COURSE', 'nullable', 'uuid'],
        ], ['title.*' => 'Escribe qué es, en hasta 160 letras.', 'starts_at.*' => 'Elige el día y la hora.', 'minutes.*' => 'De 5 minutos a un día.', 'url.*' => 'El enlace tiene que empezar con https://', 'audience.*' => 'Elige para quién es.', 'course_id.*' => 'Elige un curso.']);
        $audience = $request->string('audience')->value();
        $this->calendar->save($id, [
            'title' => trim($request->string('title')->value()), 'starts_at' => CarbonImmutable::parse($request->string('starts_at')->value()), 'duration_minutes' => $request->integer('minutes'),
            'url' => $request->string('url')->value() ?: null, 'audience' => $audience, 'course_id' => $audience === 'COURSE' ? $request->string('course_id')->value() : null,
        ]);

        return new JsonResponse(['data' => true], $status);
    }
}
