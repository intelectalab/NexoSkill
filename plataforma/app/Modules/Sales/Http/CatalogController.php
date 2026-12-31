<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Courses\Application\Contracts\Waiting;
use App\Modules\Files\Application\Contracts\WorkStore;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Sales\Application\Interests;
use App\Modules\Sales\Application\Offers;
use App\Modules\Sales\Application\OnlinePayments;
use App\Modules\Sales\Application\Orders;
use App\Modules\Sales\Application\PayMethods;
use App\Modules\Sales\Application\Plans;
use App\Modules\Sales\Application\Subscriptions;
use App\Modules\Tenancy\Application\Contracts\Features;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Lo que hace quien compra. Un niño nunca ve precios. */
final readonly class CatalogController
{
    public function __construct(private Offers $offers, private Orders $orders, private Features $features, private CourseDirectory $courses, private CurrentPerson $person, private OnlinePayments $online, private CourseSeats $seats, ChildClassrooms $classrooms, private Plans $plans, private Subscriptions $subscriptions, private TenantContext $context, private Waiting $waiting, private Interests $interests)
    {
        abort_if($classrooms->isKeptFromPrices($person->id()), 404);
    }

    public function index(): JsonResponse
    {
        $shown = $this->features->sells() ? $this->offers->catalog($this->courses->attended($this->person->id()), $this->orders->openByProduct(), $this->seats->tried($this->person->id()), waiting: $this->waiting->of($this->person->id())) : ['data' => [], 'bundles' => [], 'areas' => []];

        return new JsonResponse([...$shown, ...$this->interests->of($this->person->id(), $shown['data']), 'plans' => $this->plans->listed(), 'subscription' => $this->subscription()]);
    }

    public function buy(Request $request, string $course): JsonResponse
    {
        return $this->order($request, $course, false);
    }

    public function buyBundle(Request $request, string $bundle): JsonResponse
    {
        return $this->order($request, $bundle, true);
    }

    /** Probar las primeras secciones, sin pagar ni pedir nada. */
    public function tryOut(string $course): Response
    {
        abort_unless($this->features->sells(), 404);
        if (isset($this->courses->attended($this->person->id())[$course])) {
            throw ValidationException::withMessages(['course' => 'Ya estás en este curso.']);
        }
        $this->offers->startTrial($course, $this->person->id());

        return new Response(status: 204);
    }

    /** Qué quiere estudiar: con eso se le recomiendan cursos. */
    public function interest(Request $request): JsonResponse
    {
        $this->interests->choose($this->person->id(), $request->string('choice')->value() ?: null);

        return $this->index();
    }

    /** El curso está lleno: se le avisa cuando haya un cupo. */
    public function wait(string $course): JsonResponse
    {
        abort_unless($this->features->sells() && $this->offers->listed($course, false) !== null, 404);
        $this->waiting->enter($course, $this->person->id());

        return $this->index();
    }

    /** Cuánto queda con un cupón, antes de pedir nada. */
    public function quote(Request $request): JsonResponse
    {
        abort_unless($this->features->sells(), 404);
        $request->validate(['id' => ['required', 'uuid'], 'bundle' => ['required', 'boolean'], 'coupon' => ['required', 'string', 'max:20']], ['coupon.*' => 'Escribe el código del cupón.']);

        return new JsonResponse(['data' => $this->orders->quote($request->string('id')->value(), $request->boolean('bundle'), $request->string('coupon')->trim()->value())]);
    }

    private function order(Request $request, string $id, bool $isBundle): JsonResponse
    {
        abort_unless($this->features->sells(), 404);
        $request->validate(['parts' => ['nullable', 'integer', 'between:1,12'], 'coupon' => ['nullable', 'string', 'max:20']], ['parts.*' => 'Elige en cuántas cuotas.', 'coupon.*' => 'Ese cupón no existe.']);
        $order = $this->orders->buy($id, $isBundle, $request->integer('parts', 1) ?: 1, $request->string('coupon')->trim()->value());

        return new JsonResponse(['data' => $this->orders->find($order)], 201);
    }

    public function purchases(): JsonResponse
    {
        $range = $this->online->range();
        $orders = array_map(fn (array $o): array => [...$o, 'online' => $o['status'] === 'PENDING' && ! $o['checking'] && OnlinePayments::covers((string) $o['total'], $range)], $this->orders->mine());

        return new JsonResponse(['data' => $orders, 'instructions' => $this->offers->instructions(), 'plan' => $this->context->elevate(fn (): ?array => $this->subscriptions->mine($this->person->id()))]);
    }

    /** Tomar un plan por mes: crea la orden del primero. */
    public function subscribe(string $plan): JsonResponse
    {
        return new JsonResponse(['data' => $this->orders->find($this->orders->subscribe($plan))], 201);
    }

    public function choose(Request $request): JsonResponse
    {
        $request->validate(['course_id' => ['required', 'uuid'], 'instead' => ['nullable', 'uuid']], ['course_id.*' => 'Elige un curso.', 'instead.*' => 'Elige cuál dejas.']);
        $this->context->elevate(fn () => $this->subscriptions->choose($this->person->id(), $request->string('course_id')->value(), $request->string('instead')->value() ?: null));

        return $this->purchases();
    }

    public function cancelPlan(): JsonResponse
    {
        $this->context->elevate(fn () => $this->subscriptions->cancel($this->ownPlan()));

        return $this->purchases();
    }

    public function resumePlan(): JsonResponse
    {
        $this->context->elevate(fn () => $this->subscriptions->resume($this->ownPlan()));

        return $this->purchases();
    }

    private function ownPlan(): string
    {
        return (string) ($this->subscriptions->live($this->person->id())->id ?? abort(404));
    }

    /** @return array{plan_id: string, active: bool}|null */
    private function subscription(): ?array
    {
        $s = $this->context->elevate(fn (): ?stdClass => $this->subscriptions->live($this->person->id()));

        return $s === null ? null : ['plan_id' => (string) $s->plan_id, 'active' => $s->status === 'ACTIVE'];
    }

    public function report(Request $request, string $order): JsonResponse
    {
        $request->validate(['parts' => ['nullable', 'integer', 'between:1,12'], 'method' => ['required', Rule::in(PayMethods::remote())], 'reference' => ['required', 'string', 'max:40', 'regex:/^[\p{L}\p{N} .\/-]+$/uD'], 'receipt' => ['nullable', 'uuid']],
            ['parts.*' => 'Elige cuántas cuotas pagaste.', 'method.*' => 'Elige cómo pagaste.', 'reference.*' => 'Escribe el número de operación que aparece en tu constancia.']);
        $this->orders->report($order, $request->string('method')->value(), $request->string('reference')->squish()->value(), $request->integer('parts', 1) ?: 1, $request->string('receipt')->value() ?: null);

        return $this->purchases();
    }

    /** La foto o el PDF de su constancia, antes de avisar el pago. */
    public function receipt(Request $request, WorkStore $works): JsonResponse
    {
        $request->validate(['file' => ['required', 'file']], ['file.*' => 'Elige una foto o un PDF de tu comprobante.']);
        $file = $request->file('file');
        assert($file instanceof UploadedFile);

        return new JsonResponse(['data' => $works->storeWork($file, ['PDF', 'IMAGE'], 10, WorkStore::RECEIPT)], 201);
    }

    public function cancel(string $order): JsonResponse
    {
        $this->orders->cancelOwn($order);

        return $this->purchases();
    }
}
