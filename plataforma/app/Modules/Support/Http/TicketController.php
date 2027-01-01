<?php

declare(strict_types=1);

namespace App\Modules\Support\Http;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Support\Application\Tickets;
use App\Modules\Support\Application\Visits;
use App\Shared\Desk\Browser;
use App\Shared\Desk\DeskHttp;
use App\Shared\Desk\TicketFlow;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Lo que hace quien pregunta. */
final readonly class TicketController
{
    private const array BODY = ['body' => ['required', 'string', 'max:5000']];

    public function __construct(private Tickets $tickets) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->tickets->mine(), 'total' => $this->tickets->count()]);
    }

    /** Lo que más se pregunta, según quién es. Lo escribe el equipo de NexoSkill. */
    public function help(CurrentPerson $person): JsonResponse
    {
        return new JsonResponse(['data' => DB::table('platform_help')->where('is_published', true)->whereRaw('? = any(roles)', [$person->role()])->orderBy('position')->orderBy('title')->get(['id', 'title', 'body'])]);
    }

    public function choices(): JsonResponse
    {
        return new JsonResponse(['data' => $this->tickets->choices()]);
    }

    public function show(string $ticket): JsonResponse
    {
        return new JsonResponse(['data' => $this->tickets->openMine($ticket)]);
    }

    public function store(Request $request): JsonResponse
    {
        $request->validate(['subject' => ['required', 'string', 'max:120'], 'topic' => ['required_without:area_id', 'nullable', Rule::in(DeskHttp::TOPICS)], 'area_id' => ['nullable', 'uuid'], 'impact' => ['nullable', Rule::in(array_keys(TicketFlow::IMPACTS))],
            'course_id' => ['nullable', 'uuid'], 'raised_from' => ['nullable', 'uuid'], 'page' => ['nullable', 'string', 'max:200', 'regex:/^\/[^\s?#]*$/'], ...self::BODY], [...DeskHttp::TEXTS, 'course_id.*' => 'Elige uno de tus cursos.']);
        $text = fn (string $field): ?string => $request->string($field)->value() ?: null;
        $id = $this->tickets->ask(['subject' => $request->string('subject')->squish()->value(), 'topic' => $text('topic') ?? 'OTHER', 'area_id' => $text('area_id'), 'impact' => $text('impact'), 'course_id' => $text('course_id'),
            'raised_from' => $text('raised_from'), 'body' => $request->string('body')->trim()->value(), 'browser' => Browser::name($request->userAgent()), 'page' => $text('page')]);

        return $this->show($id)->setStatusCode(201);
    }

    public function add(Request $request, string $ticket): JsonResponse
    {
        $request->validate(self::BODY, DeskHttp::TEXTS);
        $this->tickets->add($ticket, $request->string('body')->trim()->value());

        return $this->show($ticket);
    }

    public function solved(string $ticket): JsonResponse
    {
        $this->tickets->solved($ticket);

        return $this->show($ticket);
    }

    public function rate(Request $request, string $ticket): JsonResponse
    {
        $request->validate(['rating' => ['required', 'integer', 'between:1,5'], 'rating_note' => ['nullable', 'string', 'max:500']], DeskHttp::TEXTS);
        $this->tickets->rate($ticket, $request->integer('rating'), $request->string('rating_note')->trim()->value() ?: null);

        return $this->show($ticket);
    }

    /** NexoSkill pidió ver el aula para ayudar. */
    public function decideVisit(Request $request, Visits $visits, string $ticket): JsonResponse
    {
        $request->validate(['accept' => ['required', 'boolean']]);
        $visits->decide($ticket, $request->boolean('accept'));

        return $this->show($ticket);
    }

    public function closeVisit(Visits $visits, string $ticket): JsonResponse
    {
        $visits->close($ticket);

        return $this->show($ticket);
    }

    public function recent(): JsonResponse
    {
        return new JsonResponse(['data' => $this->tickets->recent()]);
    }
}
