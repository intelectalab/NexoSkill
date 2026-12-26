<?php

declare(strict_types=1);

namespace App\Modules\Billing\Http;

use App\Modules\Billing\Application\PlanReport;
use App\Modules\Billing\Domain\Events\PlanWanted;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** «Plan y consumo», de la administración de la institución. */
final readonly class PlanController
{
    public function show(PlanReport $report, TenantContext $context): JsonResponse
    {
        return new JsonResponse(['data' => $context->elevate($report->show(...))]);
    }

    /** No cambia nada: le llega al equipo de NexoSkill como interesado. */
    public function request(Request $request, TenantContext $context, CurrentPerson $me, StudentDirectory $people): JsonResponse
    {
        $request->validate(['plan' => ['required', 'string', 'max:60'], 'message' => ['nullable', 'string', 'max:800']], ['plan.*' => 'Elige un plan.', 'message.*' => 'El mensaje admite hasta 800 letras.']);
        $person = $people->reachable([$me->id()])[$me->id()] ?? abort(409, 'Confirma primero tu correo.');
        event(new PlanWanted((string) $context->tenantId(), (string) DB::table('tenants')->value('name'), $person['name'], $person['email'], $request->string('plan')->value(), $request->string('message')->trim()->value()));

        return new JsonResponse(null, 202);
    }
}
