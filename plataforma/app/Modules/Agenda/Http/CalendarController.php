<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Http;

use App\Modules\Agenda\Application\Calendar;
use App\Modules\Courses\Application\Contracts\DatedItems;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\MockExams\Application\Contracts\MockDates;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

final readonly class CalendarController
{
    private const int MAX_DAYS = 62;

    public function __construct(private Calendar $calendar, private DatedItems $dated, private MockDates $mocks, private CurrentPerson $person) {}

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

    /** Los cursos y módulos donde se puede crear algo. */
    public function places(): JsonResponse
    {
        return new JsonResponse(['data' => $this->dated->places()]);
    }

    /** Una tarea, un cuestionario, una clase o un simulacro, en borrador. Devuelve dónde quedó. */
    public function create(Request $request): JsonResponse
    {
        $in = $request->validate([
            'type' => ['required', 'in:TASK,QUIZ,LIVE,MOCK'], 'title' => ['required', 'string', 'max:160'], 'course_id' => ['required', 'uuid'], 'section_id' => ['nullable', 'uuid'],
            'opens_at' => ['nullable', 'required_if:type,LIVE', 'date'], 'closes_at' => ['nullable', 'date', 'after:opens_at'], 'minutes' => ['required', 'integer', 'between:5,600'], 'url' => ['nullable', 'string', 'max:1000'],
            'text' => ['nullable', 'string', 'max:20000'], 'times' => ['integer', 'between:1,40'],
        ], ['type.*' => 'Elige qué quieres crear.', 'title.*' => 'Escribe un título, de hasta 160 letras.', 'course_id.*' => 'Elige un curso.', 'section_id.*' => 'Elige un módulo.', 'opens_at.*' => 'Elige el día y la hora.',
            'closes_at.after' => 'El cierre tiene que ser después de la apertura.', 'closes_at.*' => 'Elige el día y la hora.', 'minutes.*' => 'De 5 a 600 minutos.', 'times.*' => 'De 1 a 40 semanas.', 'text.*' => 'Es demasiado largo: hasta 20 000 letras.']);
        $isMock = $in['type'] === 'MOCK';
        abort_unless($this->person->may($isMock ? 'exams.manage' : 'courses.edit'), 403, 'Tu rol no permite crear esto.');
        $at = fn (string $key): ?CarbonImmutable => isset($in[$key]) ? CarbonImmutable::parse($in[$key])->utc() : null;
        $title = trim($in['title']);
        try {
            $id = $isMock ? $this->mocks->create($in['course_id'], $title, (int) $in['minutes'], $at('opens_at'), $at('closes_at'))
                : $this->dated->create($in['course_id'], ['type' => $in['type'], 'title' => $title, 'section_id' => $in['section_id'] ?? null, 'opens_at' => $at('opens_at'), 'closes_at' => $at('closes_at'),
                    'minutes' => (int) $in['minutes'], 'url' => trim((string) ($in['url'] ?? '')), 'text' => trim((string) ($in['text'] ?? '')), 'times' => (int) ($in['times'] ?? 1)]);
        } catch (ValidationException $e) {
            // El formulario del curso los llama de otro modo
            throw ValidationException::withMessages(collect($e->errors())->mapWithKeys(fn (array $m, string $field): array => [(string) preg_replace('/^(shared|graded|rule)\./', '', $field) => $m])->all());
        }

        return new JsonResponse(['data' => ['id' => $id]], 201);
    }

    /** Arrastrar algo a otro día. */
    public function move(Request $request): JsonResponse
    {
        $in = $request->validate(['entry' => ['required', 'string', 'max:60'], 'at' => ['required', 'date'], 'course_id' => ['nullable', 'uuid'], 'mock' => ['boolean']], ['at.*' => 'Elige el día y la hora.']);
        $this->calendar->move($in['entry'], CarbonImmutable::parse($in['at'])->utc(), $in['course_id'] ?? null, (bool) ($in['mock'] ?? false));

        return new JsonResponse(['data' => true]);
    }

    public function destroy(Request $request, string $event): JsonResponse
    {
        $this->calendar->remove($event, $request->boolean('following'));

        return new JsonResponse(null, 204);
    }

    private function save(Request $request, ?string $id, int $status): JsonResponse
    {
        $request->validate([
            'title' => ['required', 'string', 'max:160'], 'starts_at' => ['required', 'date'], 'minutes' => ['required', 'integer', 'between:5,1440'], 'url' => ['nullable', 'string', 'max:2000', 'regex:#^https://\S+$#'],
            'kind' => ['in:EVENT,REMINDER'], 'note' => ['nullable', 'string', 'max:4000'], 'times' => ['integer', 'between:1,40'],
            'audience' => ['required', 'in:PERSONAL,COURSE,STAFF,ALL'], 'course_id' => ['required_if:audience,COURSE', 'nullable', 'uuid'],
        ], ['title.*' => 'Escribe qué es, en hasta 160 letras.', 'starts_at.*' => 'Elige el día y la hora.', 'minutes.*' => 'De 5 minutos a un día.', 'url.*' => 'El enlace tiene que empezar con https://', 'note.*' => 'Usa hasta 4000 letras.', 'times.*' => 'De 1 a 40 semanas.', 'audience.*' => 'Elige para quién es.', 'course_id.*' => 'Elige un curso.']);
        $isReminder = $request->string('kind')->value() === 'REMINDER';
        $audience = $isReminder ? 'PERSONAL' : $request->string('audience')->value();
        $this->calendar->save($id, [
            'kind' => $isReminder ? 'REMINDER' : 'EVENT', 'note' => trim($request->string('note')->value()) ?: null,
            'title' => trim($request->string('title')->value()), 'starts_at' => CarbonImmutable::parse($request->string('starts_at')->value()), 'duration_minutes' => $request->integer('minutes'),
            'url' => $request->string('url')->value() ?: null, 'audience' => $audience, 'course_id' => $audience === 'COURSE' ? $request->string('course_id')->value() : null,
        ], $request->integer('times', 1));

        return new JsonResponse(['data' => true], $status);
    }
}
