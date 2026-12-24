<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Sales\Application\Offers;
use App\Modules\Sales\Application\OnlinePayments;
use App\Modules\Sales\Application\Orders;
use App\Modules\Tenancy\Application\Contracts\Features;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Lo que hace quien compra. Un niño nunca ve precios. */
final readonly class CatalogController
{
    /** Con estos se puede avisar un pago; en efectivo o con tarjeta lo registra la institución. */
    private const array REMOTE = ['YAPE', 'PLIN', 'TRANSFER', 'DEPOSIT'];

    public function __construct(private Offers $offers, private Orders $orders, private Features $features, private CourseDirectory $courses, private CurrentPerson $person, private OnlinePayments $online, private CourseSeats $seats, ChildClassrooms $classrooms)
    {
        abort_if($classrooms->isChild($person->id()), 404);
    }

    public function index(): JsonResponse
    {
        return new JsonResponse($this->features->sells() ? $this->offers->catalog($this->courses->attended($this->person->id()), $this->orders->openByProduct(), $this->seats->tried($this->person->id())) : ['data' => [], 'bundles' => []]);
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
        $isOpen = $this->online->isOpen();
        $orders = array_map(fn (array $o): array => [...$o, 'online' => $isOpen && $o['status'] === 'PENDING' && ! $o['checking'] && OnlinePayments::covers((string) $o['total'])], $this->orders->mine());

        return new JsonResponse(['data' => $orders, 'instructions' => $this->offers->instructions()]);
    }

    public function report(Request $request, string $order): JsonResponse
    {
        $request->validate(['method' => ['required', Rule::in(self::REMOTE)], 'reference' => ['required', 'string', 'max:40', 'regex:/^[\p{L}\p{N} .\/-]+$/uD']],
            ['method.*' => 'Elige cómo pagaste.', 'reference.*' => 'Escribe el número de operación que aparece en tu constancia.']);
        $this->orders->report($order, $request->string('method')->value(), $request->string('reference')->squish()->value());

        return $this->purchases();
    }

    public function cancel(string $order): JsonResponse
    {
        $this->orders->cancelOwn($order);

        return $this->purchases();
    }
}
