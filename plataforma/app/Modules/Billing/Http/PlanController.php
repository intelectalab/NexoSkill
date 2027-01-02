<?php

declare(strict_types=1);

namespace App\Modules\Billing\Http;

use App\Modules\Billing\Application\Contracts\ActiveStudents;
use App\Modules\Billing\Application\Contracts\PlanCoupons;
use App\Modules\Billing\Application\PlanReport;
use App\Modules\Billing\Domain\Events\PlanWanted;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** «Plan y consumo», de la administración de la institución. */
final readonly class PlanController
{
    public function show(PlanReport $report, TenantContext $context): JsonResponse
    {
        return new JsonResponse(['data' => $context->elevate($report->show(...))]);
    }

    /** Con nombres, los alumnos que contaron en un mes. */
    public function students(string $month, ActiveStudents $students, TenantContext $context): BinaryFileResponse
    {
        abort_unless(preg_match(ActiveStudents::MONTH, $month) === 1, 404);

        return $context->elevate(fn (): BinaryFileResponse => $students->sheet(DB::connection(), (string) $context->tenantId(), $month));
    }

    /** No cambia nada: le llega al equipo de NexoSkill como interesado. */
    public function request(Request $request, TenantContext $context, CurrentPerson $me, StudentDirectory $people, PlanCoupons $coupons): JsonResponse
    {
        $request->validate(['plan' => ['required', 'string', 'max:60'], 'message' => ['nullable', 'string', 'max:800'], 'coupon' => ['nullable', 'string', 'max:20']], ['coupon.*' => 'Ese cupón no existe.', 'plan.*' => 'Elige un plan.', 'message.*' => 'El mensaje admite hasta 800 letras.']);
        $coupon = $request->string('coupon')->trim()->value();
        $coupon = $coupon === '' ? null : $coupons->usable($coupon, (string) $context->tenantId());
        $person = $people->reachable([$me->id()])[$me->id()] ?? abort(409, 'Confirma primero tu correo.');
        event(new PlanWanted((string) $context->tenantId(), (string) DB::table('tenants')->value('name'), $person['name'], $person['email'], $request->string('plan')->value(), trim($request->string('message')->trim()->value().($coupon === null ? '' : "\nTiene el cupón {$coupon['code']}: {$coupon['percent']} % menos."))));

        return new JsonResponse(null, 202);
    }
}
