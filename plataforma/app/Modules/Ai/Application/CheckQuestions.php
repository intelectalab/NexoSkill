<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Modules\Questions\Application\Contracts\WrittenQuestions;

/**
 * Hace resolver las preguntas en otra llamada, sin su respuesta.
 *
 * @phpstan-import-type Written from WrittenQuestions
 */
final readonly class CheckQuestions
{
    public function __construct(private AiProvider $provider, private Credits $credits, private SecondOpinion $second) {}

    /**
     * @param  array<int, Written>  $good  por su número
     * @return array<int, string>|null por qué se duda de cada una; nulo si no se pudo comprobar
     */
    public function __invoke(string $jobId, array $good): ?array
    {
        try {
            [$ask, $keys] = $this->second->ask($good);
            $answer = $this->provider->for($jobId)->ask($ask);
        } catch (AiFailed $e) {
            // Las preguntas ya están: se entregan, y se dice que nadie más las resolvió
            $e->spent && $this->credits->note($jobId, 'CHECK', $e->spent, Prompts::VERSION);
            report($e);

            return null;
        }
        $this->credits->note($jobId, 'CHECK', $answer->spent, Prompts::VERSION);

        return SecondOpinion::doubts($keys, $answer->data);
    }
}
