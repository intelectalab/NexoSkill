<?php

declare(strict_types=1);

namespace App\Modules\Support\Http;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\DatedItems;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Support\Application\InstitutionSide;
use App\Shared\Desk\DeskHttp;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/** El soporte de una institución: lo atiende su administración. */
final readonly class DeskController
{
    private DeskHttp $http;

    public function __construct(private InstitutionSide $side, private TenantContext $context, private StudentDirectory $people)
    {
        $this->http = new DeskHttp($side);
    }

    public function index(Request $request): JsonResponse
    {
        $this->side->ready();

        return $this->http->index($request);
    }

    public function show(string $ticket): JsonResponse
    {
        return $this->http->show($ticket);
    }

    public function say(Request $request, string $ticket): JsonResponse
    {
        return $this->http->say($request, $ticket);
    }

    public function change(Request $request, CourseDirectory $courses, AuditTrail $audit, string $ticket): JsonResponse
    {
        $before = $this->http->desk->find($ticket);
        $answer = $this->http->change($request, $ticket, fn (string $id): ?string => $courses->titles([$id])[$id] ?? null);
        if ($request->input('status') === 'SOLVED' && ! in_array($before->status, ['SOLVED', 'CLOSED'], true)) {
            $audit->note('support.closed', 'support', $ticket, ['name' => $before->subject]);
        }

        return $answer;
    }

    public function merge(Request $request, string $ticket): JsonResponse
    {
        return $this->http->merge($request, $ticket);
    }

    public function take(Request $request): JsonResponse
    {
        $person = $request->string('person')->value();
        if ($person !== '' && ! array_any(['STUDENT', 'TEACHER', 'PARENT'], fn (string $role): bool => in_array($person, $this->people->withRole($role), true))) {
            throw ValidationException::withMessages(['person' => 'Elige quién preguntó.']);
        }

        return $this->http->take($request, (string) $this->context->tenantId());
    }

    /** A quién se le anota un ticket. */
    public function people(Request $request): JsonResponse
    {
        $request->validate(['q' => ['required', 'string', 'max:100']]);
        $found = [];
        foreach (['STUDENT', 'TEACHER', 'PARENT'] as $role) {
            foreach ($this->people->search($request->string('q')->value(), $role, 10) as $p) {
                $found[$p['id']] ??= ['id' => $p['id'], 'name' => "{$p['first_name']} {$p['last_name']}", 'role' => $role];
            }
        }

        return new JsonResponse(['data' => array_values($found)]);
    }

    public function courses(DatedItems $dated): JsonResponse
    {
        return new JsonResponse(['data' => array_map(fn (array $c): array => ['id' => $c['id'], 'title' => $c['title']], $dated->places())]);
    }

    public function report(Request $request): JsonResponse
    {
        $this->side->ready();

        return $this->http->report($request);
    }

    public function setup(): JsonResponse
    {
        $this->side->ready();

        return $this->http->setup();
    }

    public function saveArea(Request $request, ?string $area = null): JsonResponse
    {
        return $this->http->saveArea($request, $area);
    }

    public function removeArea(string $area): JsonResponse
    {
        return $this->http->removeArea($area);
    }

    public function away(Request $request, string $person): JsonResponse
    {
        return $this->http->away($request, $person);
    }

    public function saveHolidays(Request $request): JsonResponse
    {
        return $this->http->saveHolidays($request);
    }

    public function saveReply(Request $request, ?string $reply = null): JsonResponse
    {
        return $this->http->saveReply($request, $reply);
    }

    public function removeReply(string $reply): JsonResponse
    {
        return $this->http->removeReply($reply);
    }
}
