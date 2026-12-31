<?php

declare(strict_types=1);

namespace App\Modules\Ai\Http;

use App\Modules\Ai\Application\Accounts;
use App\Modules\Ai\Application\AiFailed;
use App\Modules\Ai\Application\Credits;
use App\Modules\Ai\Application\Providers;
use App\Modules\Ai\Domain\Vendor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** La cuenta de IA de la institución: conectarla y quitarla. La llave entra y no vuelve a salir. */
final readonly class OwnKeyController
{
    public function __construct(private Accounts $accounts) {}

    public function show(): JsonResponse
    {
        return new JsonResponse(['data' => $this->accounts->connection(), 'open' => $this->accounts->isOpen(), 'default' => Vendor::server()->value,
            'providers' => array_map(fn (Vendor $v): array => ['id' => $v->value, 'name' => $v->label(), 'begins' => $v->begins(), 'pdf' => $v->readsPdf()], Vendor::cases())]);
    }

    public function connect(Request $request, Providers $providers, Credits $credits): JsonResponse
    {
        $request->validate(['provider' => ['sometimes', Rule::enum(Vendor::class)], 'secret_key' => ['required', 'string', 'max:300'], 'teacher_limit' => ['required', 'integer', 'between:0,1000000']], [
            'provider.*' => 'Elige un proveedor de la lista.', 'secret_key.*' => 'Pega la llave completa.', 'teacher_limit.*' => 'Escribe un número de 0 a 1,000,000. 0 es sin límite.',
        ]);
        $key = $request->string('secret_key')->value();
        $vendor = $request->enum('provider', Vendor::class) ?? Vendor::server();
        $vendor->accepts($key) || throw ValidationException::withMessages(['secret_key' => "Esa llave no es de {$vendor->label()}. Pégala completa: empieza con «{$vendor->begins()}»."]);
        try {
            $problem = $providers->of($vendor)->tryKey($key);
        } catch (AiFailed $e) {
            report($e);
            throw ValidationException::withMessages(['secret_key' => 'El proveedor de IA no responde. Intenta otra vez en unos minutos.']);
        }
        $problem === null || throw ValidationException::withMessages(['secret_key' => $problem->onSave()]);
        $credits->configure(['teacher_limit' => $request->integer('teacher_limit')]);
        $this->accounts->connect($key, $vendor);

        return $this->show();
    }

    public function disconnect(): JsonResponse
    {
        $this->accounts->disconnect();

        return $this->show();
    }
}
