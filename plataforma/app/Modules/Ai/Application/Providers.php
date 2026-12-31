<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Modules\Ai\Domain\AccountProblem;
use App\Modules\Ai\Domain\Vendor;
use Illuminate\Contracts\Container\Container;
use LogicException;
use SensitiveParameter;

/** Elige quién escribe cada pedido: el proveedor de la cuenta de su institución o, si no conectó ninguna, el del servidor. */
final readonly class Providers implements AiProvider
{
    public function __construct(private Container $app, private Accounts $accounts) {}

    public function of(Vendor $vendor): AiProvider
    {
        return $this->app->make("ai.{$vendor->value}");
    }

    public function isOpen(): bool
    {
        return $this->accounts->isOpen();
    }

    public function for(string $jobId): AiProvider
    {
        return $this->of($this->accounts->of($jobId)->vendor)->for($jobId);
    }

    public function ask(Ask $ask): Answer
    {
        // Sin decir de quién es el pedido no se paga con ninguna cuenta: la de la plataforma no es la de repuesto
        throw new LogicException('Primero se dice para qué pedido es.');
    }

    public function tryKey(#[SensitiveParameter] string $key): ?AccountProblem
    {
        return $this->of(Vendor::server())->tryKey($key);
    }
}
