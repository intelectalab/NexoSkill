<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Files\Application\Contracts\TextFiles;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Platform\Infrastructure\SupportStore;
use App\Modules\Support\Domain\Events\QuestionAnswered;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use stdClass;
use Symfony\Component\HttpFoundation\Response;

/** Lo que las administraciones de las instituciones le preguntan al equipo de NexoSkill. */
final readonly class SupportController
{
    public function __construct(private SupportStore $store, private TenantContext $context, private StudentDirectory $people) {}

    public function index(Request $request): JsonResponse
    {
        $request->validate(['status' => ['nullable', Rule::in(['OPEN', 'ANSWERED', 'CLOSED'])], 'page' => ['nullable', 'integer', 'between:1,100000']]);
        $page = $this->store->page($request->string('status')->value() ?: 'OPEN');

        return new JsonResponse(['data' => array_map(self::shown(...), $page->items()), 'waiting' => $this->store->waiting(), 'meta' => ['total' => $page->total(), 'page' => $page->currentPage(), 'pages' => $page->lastPage()]]);
    }

    public function show(string $ticket): JsonResponse
    {
        $found = $this->store->find($ticket);
        $messages = $this->store->messages($ticket);
        $ids = array_values(array_unique(array_filter(array_column($messages, 'author_id'), is_string(...))));
        $names = $this->context->runForTenant($found->tenant_id, fn (): array => $this->context->elevate(fn (): array => $this->people->describe($ids)));

        return new JsonResponse(['data' => [...self::shown($found), 'messages' => array_map(fn (stdClass $m): array => [
            'id' => $m->id, 'mine' => $m->author_id === null, 'author' => isset($names[$m->author_id ?? '']) ? "{$names[$m->author_id]['first_name']} {$names[$m->author_id]['last_name']}" : '', 'body' => $m->body, 'at' => $m->created_at,
        ], $messages)]]);
    }

    /** Un archivo que alguien puso en su consulta. Ningún otro de su institución se abre desde aquí. */
    public function textFile(string $file, TextFiles $files): Response
    {
        $institution = $this->store->institutionOfFile($file) ?? abort(404);

        return $this->context->runForTenant($institution, fn (): ?Response => $files->open($file)) ?? abort(404);
    }

    public function answer(Request $request, string $ticket): JsonResponse
    {
        $request->validate(['body' => ['required', 'string', 'max:5000']], ['body.*' => 'Escribe la respuesta, en hasta 5000 letras.']);
        $answered = $this->store->answer($ticket, $request->string('body')->trim()->value(), PlatformAdminId::of($request));
        $this->context->runForTenant($answered->tenant_id, fn () => event(new QuestionAnswered($ticket, $answered->author_id, $answered->subject)));

        return $this->show($ticket);
    }

    public function prioritize(Request $request, string $ticket): JsonResponse
    {
        $request->validate(['priority' => ['required', Rule::in(['HIGH', 'MEDIUM', 'LOW'])]], ['priority.*' => 'Elige la prioridad.']);
        $this->store->change($ticket, ['priority' => $request->string('priority')->value()]);

        return $this->show($ticket);
    }

    public function close(string $ticket): JsonResponse
    {
        $this->store->change($ticket, ['status' => 'CLOSED']);

        return $this->show($ticket);
    }

    /** @return array<string, mixed> */
    private static function shown(stdClass $t): array
    {
        return ['id' => $t->id, 'who' => $t->institution, 'subject' => $t->subject, 'topic' => $t->topic, 'priority' => $t->priority, 'status' => $t->status, 'unread' => false, 'at' => $t->last_at];
    }
}
