<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Modules\Identity\Application\Contracts\OnBehalfOf;
use App\Modules\Questions\Application\Contracts\WrittenQuestions;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Escribe las preguntas de un pedido, las comprueba y cobra solo las que sirven. */
final class WriteQuestions implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public const string FAILED = 'La IA no respondió bien. No se gastaron créditos. Intenta otra vez.';

    public const string REFUSED = 'La IA no pudo escribir sobre ese tema. No se gastaron créditos. Cambia el tema o el material.';

    /** Menos que los 15 minutos tras los que se devuelve lo apartado. */
    public int $timeout = 840;

    public int $tries = 1;

    public function __construct(public readonly string $tenantId, public readonly string $userId, public readonly string $jobId, public readonly QuestionOrder $order)
    {
        $this->onConnection(config()->string('queue.long'));
        $this->onQueue('ai');
    }

    public function handle(TenantContext $context, OnBehalfOf $people, AiProvider $provider, Credits $credits, WrittenQuestions $bank, SecondOpinion $second): void
    {
        $context->runForTenant($this->tenantId, function () use ($context, $people, $provider, $credits, $bank, $second): void {
            // Con el permiso de quien lo pidió. Si ya no tiene cuenta, no se escribe nada
            $done = $people->run($this->userId, function () use ($context, $provider, $credits, $bank, $second): bool {
                $this->write($context, $provider, $credits, $bank, $second);

                return true;
            });
            if ($done === null) {
                $credits->settle($this->jobId, [], null, self::FAILED);
            }
        });
    }

    private function write(TenantContext $context, AiProvider $provider, Credits $credits, WrittenQuestions $bank, SecondOpinion $second): void
    {
        $public = $context->elevate(fn (): string => (string) DB::table('tenant_settings')->value('level'));
        try {
            $answer = $provider->ask(new Ask('WRITE', Prompts::questions($this->order->kinds), Prompts::questionOrder($this->order, $public), QuestionShapes::schema($this->order->kinds)));
        } catch (AiFailed $e) {
            $e->spent && $credits->note($this->jobId, 'WRITE', $e->spent, Prompts::VERSION);
            report($e);
            $credits->settle($this->jobId, [], null, $e->refused ? self::REFUSED : self::FAILED);

            return;
        }
        $credits->note($this->jobId, 'WRITE', $answer->spent, Prompts::VERSION);

        $written = QuestionShapes::read($answer->data, $this->order->kinds, $this->order->count);
        $seen = $bank->look($this->order->bankId, $written);
        if ($seen['ready'] === []) {
            $credits->settle($this->jobId, [], null, self::FAILED);

            return;
        }
        $good = [];
        foreach ($seen['ready'] as $ready) {
            $good[(int) $ready['number']] = $written[(int) $ready['number'] - 1];
        }
        $doubts = $this->doubts($good, $provider, $credits, $second);
        $credits->settle($this->jobId, ['QUESTION' => count($good)], [
            'bank_id' => $this->order->bankId, 'topic_id' => $this->order->topicId, 'topic' => $this->order->topic, 'level' => $this->order->level,
            'questions' => array_map(fn (array $ready): array => ['ready' => $ready, 'data' => $good[(int) $ready['number']], 'doubt' => $doubts[(int) $ready['number']] ?? null], $seen['ready']),
            'discarded' => $seen['discarded'], 'checked' => $doubts !== null,
        ]);
    }

    /**
     * @param  array<int, array{kind: string, stem: string, hint: string, explanation: string, content: array<string, mixed>}>  $good
     * @return array<int, string>|null nulo si no se pudo comprobar
     */
    private function doubts(array $good, AiProvider $provider, Credits $credits, SecondOpinion $second): ?array
    {
        try {
            [$ask, $keys] = $second->ask($good);
            $answer = $provider->ask($ask);
        } catch (AiFailed $e) {
            // Las preguntas ya están: se entregan, y se dice que nadie más las resolvió
            $e->spent && $credits->note($this->jobId, 'CHECK', $e->spent, Prompts::VERSION);
            report($e);

            return null;
        }
        $credits->note($this->jobId, 'CHECK', $answer->spent, Prompts::VERSION);

        return SecondOpinion::doubts($keys, $answer->data);
    }

    /** Si algo se rompe, lo apartado vuelve. */
    public function failed(?Throwable $e): void
    {
        app(TenantContext::class)->runForTenant($this->tenantId, fn () => app(Credits::class)->settle($this->jobId, [], null, self::FAILED));
    }
}
