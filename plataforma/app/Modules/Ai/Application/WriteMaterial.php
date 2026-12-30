<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Throwable;

/** Escribe el borrador de un material. Entra al curso cuando el docente lo lee y lo agrega. */
final class WriteMaterial implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public int $timeout = 840;

    public int $tries = 1;

    public function __construct(public readonly string $tenantId, public readonly string $jobId, public readonly MaterialOrder $order)
    {
        $this->onConnection(config()->string('queue.long'));
        $this->onQueue('ai');
    }

    public function handle(TenantContext $context, AiProvider $provider, Credits $credits): void
    {
        $context->runForTenant($this->tenantId, fn () => $context->elevate(function () use ($provider, $credits): void {
            $string = ['type' => 'string'];
            try {
                $answer = $provider->ask(new Ask('WRITE', Prompts::document($this->order, Place::here()), Prompts::materialOrder($this->order), QuestionShapes::object(['title' => $string, 'text' => $string, ...($this->order->drawings === [] ? [] : ['drawing' => ['type' => 'string', 'enum' => array_keys($this->order->drawings)]])])));
            } catch (AiFailed $e) {
                $e->spent && $credits->note($this->jobId, 'WRITE', $e->spent, Prompts::VERSION);
                report($e);
                $credits->settle($this->jobId, [], null, $e->refused ? WriteQuestions::REFUSED : WriteQuestions::FAILED);

                return;
            }
            $credits->note($this->jobId, 'WRITE', $answer->spent, Prompts::VERSION);
            $text = Prose::read($answer->data['text'] ?? null);
            $drawing = $answer->data['drawing'] ?? null;
            $text === null ? $credits->settle($this->jobId, [], null, WriteQuestions::FAILED)
                : $credits->settle($this->jobId, [$this->order->length => 1], ['material' => ['title' => Prose::line($answer->data['title'] ?? null, 90) ?: Prose::line($this->order->topic, 90), 'text' => $text,
                    ...(is_string($drawing) && isset($this->order->drawings[$drawing]) ? ['drawing' => $drawing] : [])]]);
        }));
    }

    public function failed(?Throwable $e): void
    {
        app(TenantContext::class)->runForTenant($this->tenantId, fn () => app(Credits::class)->settle($this->jobId, [], null, WriteQuestions::FAILED));
    }
}
