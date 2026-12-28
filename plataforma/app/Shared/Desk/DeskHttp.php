<?php

declare(strict_types=1);

namespace App\Shared\Desk;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/** Lo que se pide y se responde en el soporte. Lo usan las dos direcciones: la de la institución y la de NexoSkill. */
final readonly class DeskHttp
{
    public const array TOPICS = ['COURSES', 'GRADES', 'CERTIFICATES', 'ACCOUNT', 'PAYMENTS', 'OTHER'];

    public const array TEXTS = [
        'body.*' => 'Escribe el mensaje, en hasta 5000 letras.', 'subject.*' => 'Escribe el asunto, en hasta 120 letras.', 'topic.*' => 'Elige de qué trata.', 'priority.*' => 'Elige la prioridad.', 'impact.*' => 'Elige cómo te afecta.',
        'area_id.*' => 'Elige un área.', 'status.*' => 'Elige un estado.', 'assignee_id.*' => 'Elige a quién le toca.', 'tags.*' => 'Hasta 10 etiquetas de 30 letras.', 'note.*' => 'Escribe la nota, en hasta 5000 letras.',
        'into' => 'Elige con cuál se une.', 'person.*' => 'Elige quién preguntó.', 'rating.*' => 'Elige de 1 a 5.', 'rating_note.*' => 'Admite hasta 500 letras.', 'from.*' => 'Elige desde qué día.', 'to.*' => 'La fecha final va después de la primera.',
    ];

    public TicketDesk $desk;

    public DeskSetup $setup;

    public function __construct(DeskSide $side)
    {
        $this->desk = new TicketDesk($side);
        $this->setup = new DeskSetup($side);
    }

    public function index(Request $request): JsonResponse
    {
        $request->validate(['tray' => ['nullable', Rule::in(TicketDesk::TRAYS)], 'area' => ['nullable', 'uuid'], 'client' => ['nullable', 'uuid'], 'assignee' => ['nullable', 'uuid'], 'priority' => ['nullable', Rule::in(TicketFlow::PRIORITIES)],
            'status' => ['nullable', Rule::in(['OPEN', 'IN_PROGRESS', 'WAITING', 'SOLVED', 'CLOSED'])], 'from' => ['nullable', 'date_format:Y-m-d'], 'to' => ['nullable', 'date_format:Y-m-d'], 'tag' => ['nullable', 'string', 'max:30'], 'q' => ['nullable', 'string', 'max:100'], 'page' => ['nullable', 'integer', 'between:1,100000']], self::TEXTS);
        $wanted = ['tray' => $request->string('tray')->value() ?: 'ALL'];
        foreach (['area', 'client', 'assignee', 'priority', 'status', 'from', 'to', 'tag', 'q'] as $field) {
            $wanted[$field] = $request->string($field)->value() ?: null;
        }

        return new JsonResponse($this->desk->page($wanted));
    }

    public function show(string $ticket): JsonResponse
    {
        return new JsonResponse(['data' => $this->desk->open($ticket)]);
    }

    public function say(Request $request, string $ticket): JsonResponse
    {
        $request->validate(['body' => ['required', 'string', 'max:5000'], 'internal' => ['boolean'], 'solve' => ['boolean'], 'tell' => ['array', 'max:20'], 'tell.*' => ['uuid', 'distinct']], self::TEXTS);
        /** @var list<string> $tell */
        $tell = $request->array('tell');
        $this->desk->say($ticket, $request->string('body')->trim()->value(), $request->boolean('internal'), $request->boolean('solve'), $tell);

        return $this->show($ticket);
    }

    /** @param callable(string): ?string $course el nombre de un curso que quien atiende puede vincular */
    public function change(Request $request, string $ticket, callable $course): JsonResponse
    {
        $request->validate(['area_id' => ['uuid'], 'priority' => [Rule::in(TicketFlow::PRIORITIES)], 'status' => [Rule::in(['OPEN', 'IN_PROGRESS', 'WAITING', 'SOLVED'])], 'assignee_id' => ['nullable', 'uuid'],
            'tags' => ['array', 'max:10'], 'tags.*' => ['string', 'max:30', 'distinct:ignore_case', 'regex:/^[^",{}\\\\]+$/u'], 'course_id' => ['nullable', 'uuid'], 'note' => ['nullable', 'string', 'max:5000']], self::TEXTS);
        /** @var array{area_id?: string, priority?: string, status?: string, assignee_id?: string|null, tags?: list<string>, course_id?: string|null, note?: string|null} $wanted */
        $wanted = $request->only(['area_id', 'priority', 'status', 'assignee_id', 'tags', 'course_id', 'note']);
        if (isset($wanted['tags'])) {
            $wanted['tags'] = array_values(array_filter(array_map(Str::squish(...), $wanted['tags'])));
        }
        $title = isset($wanted['course_id']) ? $course($wanted['course_id']) ?? abort(422, 'Ese curso ya no está.') : null;
        $this->desk->change($ticket, [...$wanted, 'course_title' => $title]);

        return $this->show($ticket);
    }

    public function merge(Request $request, string $ticket): JsonResponse
    {
        $request->validate(['into' => ['required', 'uuid']], self::TEXTS);
        $this->desk->merge($ticket, $request->string('into')->value());

        return $this->show($request->string('into')->value());
    }

    public function take(Request $request, string $tenantId): JsonResponse
    {
        $request->validate(['person' => ['required', 'uuid'], 'subject' => ['required', 'string', 'max:120'], 'area_id' => ['required', 'uuid'], 'impact' => ['required', Rule::in(array_keys(TicketFlow::IMPACTS))], 'body' => ['required', 'string', 'max:5000']], self::TEXTS);
        $id = $this->desk->take($tenantId, $request->string('person')->value(), $request->string('subject')->squish()->value(), $request->string('area_id')->value(), $request->string('impact')->value(), $request->string('body')->trim()->value());

        return $this->show($id)->setStatusCode(201);
    }

    public function report(Request $request): JsonResponse
    {
        $request->validate(['from' => ['required', 'date_format:Y-m-d'], 'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from', 'before_or_equal:'.Carbon::parse($request->string('from')->value() ?: 'now')->addYear()->toDateString()]], self::TEXTS);

        return new JsonResponse(['data' => $this->desk->report($request->string('from')->value(), $request->string('to')->value())]);
    }

    public function setup(): JsonResponse
    {
        return new JsonResponse(['data' => $this->setup->all()]);
    }

    public function saveArea(Request $request, ?string $area = null): JsonResponse
    {
        $this->setup->saveArea($request, $area, self::TOPICS);

        return $this->setup();
    }

    public function removeArea(string $area): JsonResponse
    {
        $this->setup->removeArea($area);

        return $this->setup();
    }

    public function away(Request $request, string $person): JsonResponse
    {
        $this->setup->away($request, $person);

        return $this->setup();
    }

    public function saveHolidays(Request $request): JsonResponse
    {
        $this->setup->saveHolidays($request);

        return $this->setup();
    }

    public function saveReply(Request $request, ?string $reply = null): JsonResponse
    {
        $this->setup->saveReply($request, $reply);

        return $this->setup();
    }

    public function removeReply(string $reply): JsonResponse
    {
        $this->setup->removeReply($reply);

        return $this->setup();
    }
}
