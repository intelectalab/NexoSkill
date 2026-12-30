<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Modules\Ai\Application\AiFailed;
use App\Modules\Ai\Application\AiProvider;
use App\Modules\Ai\Application\Answer;
use App\Modules\Ai\Application\Ask;
use App\Modules\Ai\Application\Spent;
use App\Modules\Ai\Domain\AccountProblem;
use Closure;

/** Una IA que contesta lo que diga la prueba. */
final class FakeAi implements AiProvider
{
    /** @var list<Ask> */
    public array $asked = [];

    /** @var array<string, Closure(Ask): (array<string, mixed>|null)> por tarea; nulo es que falló */
    public array $answers = [];

    public bool $open = true;

    /** Poco: el tope del día suma lo de todas las pruebas que corran sobre la misma base. */
    public float $cost = 0.0001;

    public function isOpen(): bool
    {
        return $this->open;
    }

    /** @var list<string> con qué pedidos se pagó */
    public array $paid = [];

    /** Lo que diría el proveedor al probar una llave. */
    public ?AccountProblem $trouble = null;

    public function for(string $jobId): self
    {
        $this->paid[] = $jobId;

        return $this;
    }

    public function tryKey(string $key): ?AccountProblem
    {
        return $this->trouble;
    }

    public function ask(Ask $ask): Answer
    {
        $this->asked[] = $ask;
        $data = isset($this->answers[$ask->task]) ? ($this->answers[$ask->task])($ask) : null;
        $spent = new Spent('de-prueba', 100, 200, $this->cost);

        return $data === null ? throw new AiFailed('No contestó', $spent) : new Answer($data, $spent);
    }
}
