<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use Illuminate\Http\JsonResponse;
use RuntimeException;

/** La lista trae más alumnos de los que caben: no se agrega la mitad sin preguntar. */
final class ListTooLong extends RuntimeException
{
    public function __construct(public readonly int $people, public readonly int $left)
    {
        parent::__construct($left === 0
            ? 'Tu plan ya no tiene lugar para más alumnos. Suspende cuentas que ya no se usan o cambia de plan.'
            : "La lista trae $people alumnos y en tu plan ".($left === 1 ? 'cabe 1' : "caben $left").' más.');
    }

    public function report(): bool
    {
        return true;
    }

    public function render(): JsonResponse
    {
        return new JsonResponse(['code' => 'PLAN_LIMIT', 'message' => $this->getMessage(), 'key' => 'STUDENTS', 'people' => $this->people, 'left' => $this->left], 402);
    }
}
