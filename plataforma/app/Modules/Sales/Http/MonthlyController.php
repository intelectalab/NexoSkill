<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\Guardianship;
use App\Modules\Sales\Application\MonthlyFees;
use App\Modules\Sales\Application\OnlinePayments;
use App\Modules\Sales\Application\PayMethods;
use App\Modules\Tenancy\Application\Contracts\Features;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** El cobro que se repite cada mes: lo configura la institución y lo paga la familia o el estudiante. */
final readonly class MonthlyController
{
    public function __construct(private MonthlyFees $fees, private OnlinePayments $online, private ChargeRequest $charge, private Guardianship $family, private Features $features, private CurrentPerson $person) {}

    public function index(Request $request): JsonResponse
    {
        $request->validate(['show' => ['in:ALL,PAID,UNPAID'], 'q' => ['nullable', 'string', 'max:100']], ['*.*' => 'Revisa lo que buscas.']);
        /** @var 'ALL'|'PAID'|'UNPAID' $show */
        $show = $request->string('show', 'ALL')->value();

        return new JsonResponse($this->fees->page($show, $request->string('q')->trim()->value()));
    }

    public function save(Request $request): JsonResponse
    {
        $in = $request->validate([
            'is_on' => ['required', 'boolean'], 'name' => ['required', 'string', 'max:30'], 'amount' => ['required', 'regex:/^\d{1,6}(\.\d{1,2})?$/D', 'numeric', 'min:1'],
            'due_day' => ['required', 'integer', 'between:1,28'], 'grace_days' => ['required', 'integer', 'between:0,20'], 'pauses' => ['required', 'boolean'],
        ], ['name.*' => 'Escribe cómo se llama el cobro, en hasta 30 letras.', 'amount.*' => 'Escribe el monto en números, por ejemplo 120.50.', 'due_day.*' => 'Elige un día del 1 al 28.', 'grace_days.*' => 'De 0 a 20 días.', '*.*' => 'Revisa este dato.']);
        $this->fees->save(['is_on' => (bool) $in['is_on'], 'name' => trim($in['name']), 'amount' => (string) $in['amount'], 'due_day' => (int) $in['due_day'], 'grace_days' => (int) $in['grace_days'], 'pauses' => (bool) $in['pauses']]);

        return new JsonResponse($this->fees->page('ALL', ''));
    }

    public function collect(Request $request, string $charge): JsonResponse
    {
        $in = $request->validate(['method' => ['required', Rule::in(PayMethods::all())], 'reference' => ['nullable', 'string', 'max:40']], ['method.*' => 'Elige cómo te pagaron.', 'reference.*' => 'Admite hasta 40 letras.']);
        $this->fees->collect($charge, $in['method'], trim((string) ($in['reference'] ?? '')) ?: null);

        return new JsonResponse(['data' => true]);
    }

    public function undo(string $charge): JsonResponse
    {
        $this->fees->undo($charge);

        return new JsonResponse(['data' => true]);
    }

    public function extend(string $charge): JsonResponse
    {
        $this->fees->extend($charge);

        return new JsonResponse(['data' => true]);
    }

    public function mine(): JsonResponse
    {
        return $this->shown($this->myself());
    }

    public function form(string $charge): JsonResponse
    {
        return new JsonResponse(['data' => $this->online->monthlyForm($charge, $this->myself(), $this->person->id())]);
    }

    public function pay(Request $request, string $charge): JsonResponse
    {
        return $this->charge($request, $charge, $this->myself());
    }

    public function ofChild(string $student): JsonResponse
    {
        return $this->shown($this->child($student));
    }

    public function childForm(string $student, string $charge): JsonResponse
    {
        return new JsonResponse(['data' => $this->online->monthlyForm($charge, $this->child($student), $this->person->id())]);
    }

    public function payChild(Request $request, string $student, string $charge): JsonResponse
    {
        return $this->charge($request, $charge, $this->child($student));
    }

    /** A la página de Mercado Pago, y cómo quedó al volver. */
    public function leave(string $charge): JsonResponse
    {
        return $this->away($charge, $this->myself(), "/pagos/pagar/$charge?volver=1");
    }

    public function back(string $charge): JsonResponse
    {
        return $this->returned($charge, $this->myself());
    }

    public function leaveChild(string $student, string $charge): JsonResponse
    {
        return $this->away($charge, $this->child($student), "/pagos/pagar/$charge?de=$student&volver=1");
    }

    public function backChild(string $student, string $charge): JsonResponse
    {
        return $this->returned($charge, $this->child($student));
    }

    private function away(string $charge, string $student, string $back): JsonResponse
    {
        $this->charge->notTooOften();

        return new JsonResponse(['data' => ['url' => $this->online->leaveMonthly($charge, $student, $this->person->id(), $back)]]);
    }

    private function returned(string $charge, string $student): JsonResponse
    {
        $this->fees->belongs($charge, $student);

        return ChargeRequest::result($this->online->back('monthly_id', $charge));
    }

    private function shown(string $student): JsonResponse
    {
        return new JsonResponse(['data' => $this->fees->of($student, $this->online->range())]);
    }

    private function charge(Request $request, string $charge, string $student): JsonResponse
    {
        $this->charge->notTooOften();

        return ChargeRequest::result($this->online->payMonthly($charge, $student, $this->person->id(), ...ChargeRequest::source($request, 'live')));
    }

    /** Donde paga la familia, el alumno no ve montos. */
    private function myself(): string
    {
        abort_if($this->features->monthlyPayer() === 'FAMILY', 404);

        return $this->person->id();
    }

    private function child(string $student): string
    {
        $id = $this->family->child($student)['id'];
        abort_unless($this->features->monthlyPayer() === 'FAMILY', 404);

        return $id;
    }
}
