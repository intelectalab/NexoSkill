<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Platform\Infrastructure\PlatformAdmin;
use App\Shared\Leads\LeadBook;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Las instituciones interesadas en NexoSkill: escriben desde la portada y las atiende el equipo. */
final readonly class LeadController
{
    private const array NAMES = ['NEW' => 'Nuevo', 'TALKING' => 'En conversación', 'PROPOSAL' => 'Propuesta enviada', 'WON' => 'Ya es cliente', 'LOST' => 'No contrató'];

    private const array KINDS = ['company', 'higher', 'academy', 'center', 'school', 'kinder'];

    /** Desde qué página escribió: demostración, contacto, prueba de 30 días o prueba para docentes. */
    private const array ORIGINS = ['DEMO', 'CONTACT', 'TRIAL', 'TEACHER'];

    /** Desde el sitio de ventas, sin cuenta. */
    public function ask(Request $request): Response
    {
        $request->validate(['kind' => ['nullable', Rule::in(self::KINDS)], 'origin' => ['nullable', Rule::in(self::ORIGINS)]], ['kind.*' => 'Elige un tipo de institución.']);
        $this->book()->add([...LeadBook::read($request, fromWeb: true), 'kind' => $request->string('kind')->value() ?: null, 'origin' => $request->string('origin')->value() ?: 'DEMO']);

        return new Response(status: 204);
    }

    public function index(Request $request): JsonResponse
    {
        return new JsonResponse($this->book()->page($request));
    }

    public function store(Request $request): JsonResponse
    {
        return $this->show($this->book()->add(LeadBook::read($request, fromWeb: false)))->setStatusCode(201);
    }

    public function show(string $lead): JsonResponse
    {
        return new JsonResponse(['data' => $this->book()->find($lead)]);
    }

    public function update(Request $request, string $lead): JsonResponse
    {
        $this->book()->change($request, $lead, self::author($request), self::NAMES);

        return $this->show($lead);
    }

    public function note(Request $request, string $lead): JsonResponse
    {
        $this->book()->note($request, $lead, self::author($request));

        return $this->show($lead);
    }

    public function destroy(string $lead): Response
    {
        $this->book()->delete($lead);

        return new Response(status: 204);
    }

    private static function author(Request $request): string
    {
        $admin = $request->user('platform');
        abort_unless($admin instanceof PlatformAdmin, 401);

        return mb_substr((string) $admin->full_name, 0, 160);
    }

    private function book(): LeadBook
    {
        return new LeadBook(DB::connection('pgsql_platform'), 'platform_leads');
    }
}
