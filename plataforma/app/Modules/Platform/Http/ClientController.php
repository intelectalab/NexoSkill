<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Platform\Infrastructure\ClientFollowUp;
use App\Modules\Platform\Infrastructure\PlatformAdmin;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

/** Cada cliente: su salud, lo que se habló con él y lo que falta hacer. */
final readonly class ClientController
{
    public function __construct(private ClientFollowUp $clients) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->clients->all()]);
    }

    public function tasks(): JsonResponse
    {
        return new JsonResponse(['data' => $this->clients->tasks()]);
    }

    public function show(string $client): JsonResponse
    {
        return new JsonResponse(['data' => $this->clients->show($client, self::me())]);
    }

    public function save(Request $request, string $client): JsonResponse
    {
        $clean = $request->validate(['owner_id' => ['present', 'nullable', 'uuid'], 'tags' => ['present', 'array', 'max:10'], 'tags.*' => ['string', 'max:40']], ['tags.*' => 'Pon hasta 10 etiquetas de hasta 40 letras.']);
        $this->clients->save($client, $clean['owner_id'], array_values($clean['tags']));

        return $this->show($client);
    }

    public function note(Request $request, string $client): JsonResponse
    {
        $clean = $request->validate(['kind' => ['required', Rule::in(['NOTE', 'CALL', 'WHATSAPP', 'EMAIL', 'MEETING'])], 'body' => ['required', 'string', 'max:4000']], ['body.required' => 'Escribe qué pasó.', 'body.max' => 'Usa hasta 4000 letras.']);
        $this->clients->note($client, $clean['kind'], $clean['body'], self::me());

        return $this->show($client);
    }

    public function task(Request $request, string $client, ?string $row = null): JsonResponse
    {
        $needs = $row === null ? 'required' : 'sometimes';
        $clean = $request->validate(['title' => [$needs, 'string', 'max:160'], 'due_on' => [$needs, 'date_format:Y-m-d'], 'due_time' => ['sometimes', 'nullable', 'date_format:H:i'], ...($row === null ? [] : ['done' => ['sometimes', 'boolean']])],
            ['title.*' => 'Escribe qué harás, en hasta 160 letras.', 'due_on.*' => 'Elige un día.', 'due_time.*' => 'Escribe la hora así: 15:30.']);
        $this->clients->putTask($client, $row, $clean, self::me());

        return $this->show($client);
    }

    public function removeTask(string $client, string $row): JsonResponse
    {
        $this->clients->drop($client, 'tasks', $row);

        return $this->show($client);
    }

    public function contact(Request $request, string $client, ?string $row = null): JsonResponse
    {
        $clean = $request->validate(['name' => ['required', 'string', 'max:120'], 'job' => ['nullable', 'string', 'max:80'], 'email' => ['nullable', 'required_without:phone', 'email', 'max:254'], 'phone' => ['nullable', 'string', 'regex:/^[0-9+ ()-]{6,20}$/']],
            ['name.*' => 'Escribe su nombre.', 'job.*' => 'Usa hasta 80 letras.', 'email.required_without' => 'Escribe un correo o un teléfono.', 'email.*' => 'Revisa el correo.', 'phone.*' => 'Revisa el teléfono.']);
        $this->clients->contact($client, $row, ['name' => $clean['name'], 'job' => $clean['job'] ?? null, 'email' => $clean['email'] ?? null, 'phone' => $clean['phone'] ?? null]);

        return $this->show($client);
    }

    public function removeContact(string $client, string $row): JsonResponse
    {
        $this->clients->drop($client, 'contacts', $row);

        return $this->show($client);
    }

    public function mail(Request $request, string $client): JsonResponse
    {
        $clean = $request->validate(['to' => ['required', 'email', 'max:254'], 'subject' => ['required', 'string', 'max:150'], 'body' => ['required', 'string', 'max:3500']], ['to.*' => 'Elige a quién le escribes.', 'subject.*' => 'Escribe el asunto.', 'body.*' => 'Escribe el mensaje, en hasta 3500 letras.']);
        $this->clients->mail($client, $clean['to'], $clean['subject'], $clean['body'], self::me());

        return $this->show($client);
    }

    private static function me(): PlatformAdmin
    {
        $admin = Auth::guard('platform')->user();
        abort_unless($admin instanceof PlatformAdmin, 401);

        return $admin;
    }
}
