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
use Illuminate\Support\Str;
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

    public function handle(TenantContext $context, OnBehalfOf $people, AiProvider $provider, Credits $credits, WrittenQuestions $bank, CheckQuestions $check): void
    {
        $context->runForTenant($this->tenantId, function () use ($context, $people, $provider, $credits, $bank, $check): void {
            // Con el permiso de quien lo pidió. Si ya no tiene cuenta, no se escribe nada
            $done = $people->run($this->userId, function () use ($context, $provider, $credits, $bank, $check): bool {
                $this->write($context, $provider, $credits, $bank, $check);

                return true;
            });
            if ($done === null) {
                $credits->settle($this->jobId, [], null, self::FAILED);
            }
        });
    }

    private function write(TenantContext $context, AiProvider $provider, Credits $credits, WrittenQuestions $bank, CheckQuestions $check): void
    {
        $public = $context->elevate(fn (): string => (string) DB::table('tenant_settings')->value('level'));
        $at = $context->elevate(Place::here(...));
        try {
            $answer = $provider->ask(new Ask('WRITE', Prompts::questions($this->order->kinds, $at), Prompts::questionOrder($this->order, $public), QuestionShapes::schema($this->order->kinds)));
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
            // Si ninguna sirvió, que se sepa por qué: quizá basta con cambiar el pedido
            $why = $seen['discarded'][0]['message'] ?? null;
            $credits->settle($this->jobId, [], null, $why === null ? self::FAILED : 'Ninguna pasó la comprobación, así que no se gastaron créditos. '.Str::limit($why, 200));

            return;
        }
        $good = [];
        foreach ($seen['ready'] as $ready) {
            $good[(int) $ready['number']] = $written[(int) $ready['number'] - 1];
        }
        $doubts = $check($this->jobId, $good);
        $credits->settle($this->jobId, ['QUESTION' => count($good)], [
            'bank_id' => $this->order->bankId, 'topic_id' => $this->order->topicId, 'topic' => $this->order->topic, 'level' => $this->order->level,
            'questions' => array_map(fn (array $ready): array => ['ready' => $ready, 'data' => $good[(int) $ready['number']], 'doubt' => $doubts[(int) $ready['number']] ?? null], $seen['ready']),
            'discarded' => $seen['discarded'], 'checked' => $doubts !== null,
        ]);
    }

    /** Si algo se rompe, lo apartado vuelve. */
    public function failed(?Throwable $e): void
    {
        app(TenantContext::class)->runForTenant($this->tenantId, fn () => app(Credits::class)->settle($this->jobId, [], null, self::FAILED));
    }
}
