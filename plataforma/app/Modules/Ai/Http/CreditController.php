<?php

declare(strict_types=1);

namespace App\Modules\Ai\Http;

use App\Modules\Ai\Application\Credits;
use App\Modules\Ai\Domain\Events\CreditsOrdered;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** «Créditos de IA». Los precios solo salen en la compra, que está en la página del plan. */
final readonly class CreditController
{
    public function __construct(private Credits $credits, private CurrentPerson $me) {}

    public function show(): JsonResponse
    {
        return new JsonResponse(['data' => $this->credits->show($this->me)]);
    }

    /** Un docente pide más a su administración. */
    public function ask(Request $request, StudentDirectory $people): JsonResponse
    {
        $request->validate(['needed' => ['nullable', 'integer', 'between:1,1000000']]);
        $name = $people->describe([$this->me->id()])[$this->me->id()] ?? ['first_name' => 'Un docente', 'last_name' => ''];
        $this->credits->askForMore($request->filled('needed') ? $request->integer('needed') : null, trim("{$name['first_name']} {$name['last_name']}"));

        return new JsonResponse(null, 202);
    }

    public function answer(string $asked): JsonResponse
    {
        $this->credits->answerRequest($asked);

        return $this->show();
    }

    public function configure(Request $request): JsonResponse
    {
        $request->validate(['low_balance' => ['required', 'integer', 'between:0,1000000'], 'teacher_limit' => ['required', 'integer', 'between:0,1000000'], 'student_on' => ['sometimes', 'boolean'], 'student_limit' => ['sometimes', 'integer', 'between:1,1000']], [
            'student_limit.*' => 'Escribe un número de 1 a 1,000.', 'low_balance.*' => 'Escribe un número de 0 a 1,000,000.', 'teacher_limit.*' => 'Escribe un número de 0 a 1,000,000. 0 es sin límite.']);
        $this->credits->configure(['low_balance' => $request->integer('low_balance'), 'teacher_limit' => $request->integer('teacher_limit'),
            ...($request->has('student_on') ? ['student_on' => $request->boolean('student_on')] : []), ...($request->has('student_limit') ? ['student_limit' => $request->integer('student_limit')] : [])]);

        return $this->show();
    }

    public function shop(): JsonResponse
    {
        return new JsonResponse(['data' => $this->credits->shop()]);
    }

    public function buy(Request $request, TenantContext $context): JsonResponse
    {
        $request->validate(['pack_id' => ['required', 'uuid']], ['pack_id.*' => 'Elige un paquete.']);
        $id = $this->credits->buy($request->string('pack_id')->value()) ?? abort(409, 'Ese paquete ya no se vende. Elige otro.');
        event(new CreditsOrdered((string) $context->tenantId(), $id));

        return new JsonResponse(['data' => $this->credits->shop()], 201);
    }
}
