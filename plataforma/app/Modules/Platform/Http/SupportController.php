<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Files\Application\Contracts\TextFiles;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Platform\Infrastructure\PlatformAdmin;
use App\Modules\Platform\Infrastructure\TeamSide;
use App\Modules\Platform\Infrastructure\TeamVisits;
use App\Shared\Desk\DeskHttp;
use App\Shared\Tenancy\TenantContext;
use App\Shared\Text\Marks;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use stdClass;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/** Lo que las administraciones de las instituciones le preguntan al equipo de NexoSkill. Cada persona del equipo ve lo que le toca. */
final readonly class SupportController
{
    public function __construct(private TeamSide $side, private TenantContext $context, private StudentDirectory $people) {}

    public function index(Request $request): JsonResponse
    {
        return $this->http($request)->index($request);
    }

    public function show(Request $request, string $ticket): JsonResponse
    {
        return $this->http($request)->show($ticket);
    }

    public function say(Request $request, string $ticket): JsonResponse
    {
        return $this->http($request)->say($request, $ticket);
    }

    public function change(Request $request, string $ticket): JsonResponse
    {
        // Los cursos son de la institución: aquí solo se lee el nombre que quien preguntó contó
        $request->request->remove('course_id');
        $request->json()->remove('course_id');

        return $this->http($request)->change($request, $ticket, fn (string $id): ?string => null);
    }

    public function merge(Request $request, string $ticket): JsonResponse
    {
        return $this->http($request)->merge($request, $ticket);
    }

    /** Ver el aula del cliente para ayudarlo, si su administración acepta. */
    public function visit(Request $request, TeamVisits $visits, string $ticket): JsonResponse
    {
        return new JsonResponse(['data' => $visits->of($this->http($request)->desk, self::admin($request), $ticket)]);
    }

    public function askVisit(Request $request, TeamVisits $visits, string $ticket): JsonResponse
    {
        $request->validate(['reason' => ['required', 'string', 'max:300']], ['reason.*' => 'Escribe para qué necesitas verla, en hasta 300 letras.']);
        $visits->ask($this->http($request)->desk, self::admin($request), $ticket, $request->string('reason')->squish()->value());

        return $this->visit($request, $visits, $ticket);
    }

    public function openVisit(Request $request, TeamVisits $visits, string $ticket): JsonResponse
    {
        return new JsonResponse(['data' => ['url' => $visits->open($this->http($request)->desk, self::admin($request), $ticket)]]);
    }

    public function closeVisit(Request $request, TeamVisits $visits, string $ticket): JsonResponse
    {
        $visits->close($this->http($request)->desk, $ticket);

        return $this->visit($request, $visits, $ticket);
    }

    /** A nombre de alguien de la administración de una institución. */
    public function take(Request $request): JsonResponse
    {
        $request->validate(['client' => ['required', 'uuid']], ['client.*' => 'Elige la institución.']);
        $client = $request->string('client')->value();
        if (! in_array($request->string('person')->value(), array_column($this->administrators($client), 'id'), true)) {
            throw ValidationException::withMessages(['person' => 'Elige quién preguntó.']);
        }

        return $this->http($request)->take($request, $client);
    }

    public function clients(): JsonResponse
    {
        return new JsonResponse(['data' => $this->side->db()->table('tenants')->orderBy('name')->get(['id', 'name'])]);
    }

    public function people(string $client): JsonResponse
    {
        return new JsonResponse(['data' => $this->administrators($client)]);
    }

    public function report(Request $request): JsonResponse
    {
        return $this->http($request)->report($request);
    }

    public function setup(Request $request): JsonResponse
    {
        return $this->http($request)->setup();
    }

    public function saveArea(Request $request, ?string $area = null): JsonResponse
    {
        return $this->http($request)->saveArea($request, $area);
    }

    public function removeArea(Request $request, string $area): JsonResponse
    {
        return $this->http($request)->removeArea($area);
    }

    public function away(Request $request, string $person): JsonResponse
    {
        return $this->http($request)->away($request, $person);
    }

    public function saveHolidays(Request $request): JsonResponse
    {
        return $this->http($request)->saveHolidays($request);
    }

    public function saveReply(Request $request, ?string $reply = null): JsonResponse
    {
        return $this->http($request)->saveReply($request, $reply);
    }

    public function removeReply(Request $request, string $reply): JsonResponse
    {
        return $this->http($request)->removeReply($reply);
    }

    /** Un archivo que alguien puso en un ticket que esta persona ve. Ningún otro de su institución se abre desde aquí. */
    public function textFile(Request $request, string $file, TextFiles $files): Response
    {
        $messages = $this->side->db()->table('support_messages')->where('body', 'like', "%$file%")->get(['tenant_id', 'ticket_id', 'body'])->filter(fn (stdClass $m): bool => Marks::shows($m->body, $file));
        // Quien escribe el número de un archivo ajeno no tapa el de quien lo mandó: se busca donde de verdad está
        foreach ($messages as $message) {
            try {
                $this->http($request)->desk->find($message->ticket_id);
            } catch (NotFoundHttpException) {
                // Un ticket que esta persona no ve no le abre nada
                continue;
            }
            $sent = $this->context->runForTenant($message->tenant_id, fn (): ?Response => $files->open($file));
            if ($sent !== null) {
                return $sent;
            }
        }

        return abort(404);
    }

    /** @return list<array{id: string, name: string}> */
    private function administrators(string $client): array
    {
        $this->side->db()->table('tenants')->where('id', $client)->exists() || abort(404);

        return $this->context->runForTenant($client, fn (): array => $this->context->elevate(fn (): array => array_map(fn (array $p): array => ['id' => $p['id'], 'name' => "{$p['first_name']} {$p['last_name']}"], $this->people->search('', 'COORDINATOR', 100))));
    }

    private function http(Request $request): DeskHttp
    {
        return new DeskHttp($this->side->as(self::admin($request)));
    }

    private static function admin(Request $request): PlatformAdmin
    {
        $admin = $request->user('platform');

        return $admin instanceof PlatformAdmin ? $admin : abort(401);
    }
}
