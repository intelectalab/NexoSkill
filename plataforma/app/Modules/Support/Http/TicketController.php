<?php

declare(strict_types=1);

namespace App\Modules\Support\Http;

use App\Modules\Support\Application\Tickets;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final readonly class TicketController
{
    public const array TOPICS = ['COURSES', 'GRADES', 'CERTIFICATES', 'ACCOUNT', 'PAYMENTS', 'OTHER'];

    private const array BODY = ['body' => ['required', 'string', 'max:2000']];

    private const array TEXTS = ['body.*' => 'Escribe qué pasa, en hasta 2000 letras.', 'subject.*' => 'Escribe el asunto, en hasta 120 letras.', 'topic.*' => 'Elige de qué trata.', 'priority.*' => 'Elige la prioridad.'];

    public function __construct(private Tickets $tickets) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->tickets->mine()]);
    }

    public function show(string $ticket): JsonResponse
    {
        return new JsonResponse(['data' => $this->tickets->openMine($ticket)]);
    }

    public function store(Request $request): JsonResponse
    {
        $request->validate(['subject' => ['required', 'string', 'max:120'], 'topic' => ['required', Rule::in(self::TOPICS)], ...self::BODY], self::TEXTS);
        $id = $this->tickets->ask($request->string('subject')->squish()->value(), $request->string('topic')->value(), $request->string('body')->trim()->value());

        return new JsonResponse(['data' => $this->tickets->openMine($id)], 201);
    }

    public function add(Request $request, string $ticket): JsonResponse
    {
        $request->validate(self::BODY, self::TEXTS);
        $this->tickets->add($ticket, $request->string('body')->trim()->value());

        return $this->show($ticket);
    }

    public function solved(string $ticket): JsonResponse
    {
        $this->tickets->solved($ticket);

        return $this->show($ticket);
    }

    public function desk(Request $request): JsonResponse
    {
        $request->validate(['status' => ['nullable', Rule::in(['OPEN', 'ANSWERED', 'CLOSED'])], 'page' => ['nullable', 'integer', 'between:1,100000']]);

        return new JsonResponse($this->tickets->desk($request->string('status')->value() ?: 'OPEN'));
    }

    public function recent(): JsonResponse
    {
        return new JsonResponse(['data' => $this->tickets->recent()]);
    }

    public function open(string $ticket): JsonResponse
    {
        return new JsonResponse(['data' => $this->tickets->openAtDesk($ticket)]);
    }

    public function answer(Request $request, string $ticket): JsonResponse
    {
        $request->validate(self::BODY, self::TEXTS);
        $this->tickets->answer($ticket, $request->string('body')->trim()->value());

        return $this->open($ticket);
    }

    public function prioritize(Request $request, string $ticket): JsonResponse
    {
        $request->validate(['priority' => ['required', Rule::in(['HIGH', 'MEDIUM', 'LOW'])]], self::TEXTS);
        $this->tickets->prioritize($ticket, $request->string('priority')->value());

        return $this->open($ticket);
    }

    public function close(string $ticket): JsonResponse
    {
        $this->tickets->close($ticket);

        return $this->open($ticket);
    }
}
