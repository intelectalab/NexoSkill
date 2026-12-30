<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Sales\Application\OnlinePayments;
use App\Modules\Sales\Application\Orders;
use App\Modules\Sales\Application\Plans;
use App\Modules\Sales\Application\Subscriptions;
use App\Modules\Tenancy\Application\Contracts\LocalMoney;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Los planes por mes que arma la institución, y quién está suscrito. */
final readonly class PlanController
{
    private const array METHODS = ['YAPE', 'PLIN', 'TRANSFER', 'DEPOSIT', 'CASH', 'CARD'];

    private const array TEXTS = ['title.*' => 'Escribe un nombre, en hasta 120 letras.', 'summary.*' => 'Admite hasta 500 letras.', 'price.*' => 'Escribe el precio en números, por ejemplo 59.90.', 'included.*' => 'De 1 a 30 cursos, o todos.', 'courses.*' => 'Elige al menos un curso.',
        'student_id.*' => 'Elige a quien se suscribe.', 'method.*' => 'Elige cómo pagó.', 'reference.*' => 'Admite hasta 40 letras y números.'];

    public function __construct(private Plans $plans, private Subscriptions $subscriptions, private Orders $orders, private OnlinePayments $online) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->plans->all(), 'offered' => $this->plans->areOffered()]);
    }

    public function save(Request $request, ?string $plan = null): JsonResponse
    {
        abort_unless($this->plans->areOffered(), 404);
        $request->validate(['title' => ['required', 'string', 'max:120'], 'summary' => ['nullable', 'string', 'max:500'], 'price' => SalesController::amounts(), 'included' => ['nullable', 'integer', 'between:1,30'], 'listed' => ['required', 'boolean'],
            'courses' => ['present', 'array', 'list', 'max:100'], 'courses.*' => ['uuid', 'distinct'], 'categories' => ['nullable', 'array', 'list', 'max:30'], 'categories.*' => ['uuid', 'distinct']], self::TEXTS);
        /** @var list<string> $courses */
        $courses = $request->input('courses');
        // Un plan se cobra cada mes: si la pasarela no admite ese importe, se sabe ahora y no el primer mes
        $range = $this->online->range();
        if ($range !== null && ! OnlinePayments::covers($request->string('price')->value(), $range)) {
            throw ValidationException::withMessages(['price' => 'Con tu pago en línea se cobra entre '.LocalMoney::write($range['least']).' y '.LocalMoney::write($range['most']).'.']);
        }
        $this->plans->save($plan, ['title' => $request->string('title')->squish()->value(), 'summary' => $request->string('summary')->trim()->value() ?: null, 'price' => $request->string('price')->value(), 'included' => $request->integer('included') ?: null, 'listed' => $request->boolean('listed')], $courses, array_values($request->array('categories')));

        return $this->index();
    }

    /** Alguien que pagó en la institución su primer mes. */
    public function register(Request $request, string $plan): JsonResponse
    {
        $request->validate(['student_id' => ['required', 'uuid'], 'method' => ['required', Rule::in(self::METHODS)], 'reference' => ['nullable', 'string', 'max:40']], self::TEXTS);
        $this->orders->registerPlan($request->string('student_id')->value(), $plan, $request->string('method')->value(), $request->string('reference')->squish()->value() ?: null);

        return $this->index()->setStatusCode(201);
    }

    public function people(Request $request): JsonResponse
    {
        $request->validate(['status' => ['nullable', Rule::in(['ACTIVE', 'PENDING', 'ENDED'])], 'q' => ['nullable', 'string', 'max:100'], 'page' => ['nullable', 'integer', 'between:1,100000']]);

        return new JsonResponse($this->subscriptions->page($request->string('status')->value() ?: 'ACTIVE', $request->string('q')->squish()->value()));
    }

    public function cancel(string $subscription): Response
    {
        $this->subscriptions->cancel($subscription);

        return new Response(status: 204);
    }

    public function resume(string $subscription): Response
    {
        $this->subscriptions->resume($subscription);

        return new Response(status: 204);
    }
}
