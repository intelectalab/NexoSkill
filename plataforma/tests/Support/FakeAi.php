<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Modules\Ai\Application\AiFailed;
use App\Modules\Ai\Application\AiProvider;
use App\Modules\Ai\Application\Answer;
use App\Modules\Ai\Application\Ask;
use App\Modules\Ai\Application\Spent;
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

    public function ask(Ask $ask): Answer
    {
        $this->asked[] = $ask;
        $data = isset($this->answers[$ask->task]) ? ($this->answers[$ask->task])($ask) : null;
        $spent = new Spent('de-prueba', 100, 200, $this->cost);

        return $data === null ? throw new AiFailed('No contestó', $spent) : new Answer($data, $spent);
    }
}
