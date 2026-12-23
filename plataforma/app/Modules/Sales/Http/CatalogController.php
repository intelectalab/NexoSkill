<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Sales\Application\Offers;
use App\Modules\Sales\Application\Orders;
use App\Modules\Tenancy\Application\Contracts\Features;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Lo que hace quien compra. Un niño nunca ve precios. */
final readonly class CatalogController
{
    /** Con estos se puede avisar un pago; en efectivo o con tarjeta lo registra la institución. */
    private const array REMOTE = ['YAPE', 'PLIN', 'TRANSFER', 'DEPOSIT'];

    public function __construct(private Offers $offers, private Orders $orders, private Features $features, ChildClassrooms $classrooms, CurrentPerson $person)
    {
        abort_if($classrooms->isChild($person->id()), 404);
    }

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->features->sells() ? $this->offers->catalog() : []]);
    }

    public function buy(string $course): JsonResponse
    {
        abort_unless($this->features->sells(), 404);

        return new JsonResponse(['data' => $this->orders->find($this->orders->buy($course))], 201);
    }

    public function purchases(): JsonResponse
    {
        return new JsonResponse(['data' => $this->orders->mine(), 'instructions' => $this->offers->instructions()]);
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
