<?php

declare(strict_types=1);

namespace App\Modules\Ai\Http;

use App\Modules\Ai\Application\Accounts;
use App\Modules\Ai\Application\AiFailed;
use App\Modules\Ai\Application\AiProvider;
use App\Modules\Ai\Application\Credits;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/** La cuenta de IA de la institución: conectarla y quitarla. La llave entra y no vuelve a salir. */
final readonly class OwnKeyController
{
    public function __construct(private Accounts $accounts) {}

    public function show(): JsonResponse
    {
        return new JsonResponse(['data' => $this->accounts->connection(), 'open' => $this->accounts->isOpen()]);
    }

    public function connect(Request $request, AiProvider $provider, Credits $credits): JsonResponse
    {
        $request->validate(['secret_key' => ['required', 'string', 'max:300', 'regex:/^sk-ant-[A-Za-z0-9_-]{16,}$/D'], 'teacher_limit' => ['required', 'integer', 'between:0,1000000']], [
            'secret_key.*' => 'Pega la llave completa. Empieza con «sk-ant-».', 'teacher_limit.*' => 'Escribe un número de 0 a 1,000,000. 0 es sin límite.',
        ]);
        $key = $request->string('secret_key')->value();
        try {
            $problem = $provider->tryKey($key);
        } catch (AiFailed $e) {
            report($e);
            throw ValidationException::withMessages(['secret_key' => 'El proveedor de IA no responde. Intenta otra vez en unos minutos.']);
        }
        $problem === null || throw ValidationException::withMessages(['secret_key' => $problem->onSave()]);
        $credits->configure(['teacher_limit' => $request->integer('teacher_limit')]);
        $this->accounts->connect($key);

        return $this->show();
    }

    public function disconnect(): JsonResponse
    {
        $this->accounts->disconnect();

        return $this->show();
    }
}
