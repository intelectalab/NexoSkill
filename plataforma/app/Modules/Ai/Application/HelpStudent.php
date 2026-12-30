<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Throwable;

/** Escribe la ayuda que pidió un alumno. Lo que lleva ya va sin su nombre. */
final class HelpStudent implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public const string FAILED = 'No se pudo escribir la ayuda. No cuenta para tu mes. Intenta otra vez.';

    public int $timeout = 330;

    public int $tries = 1;

    public function __construct(public readonly string $tenantId, public readonly string $jobId, public readonly string $system, public readonly string $text)
    {
        $this->onConnection(config()->string('queue.long'));
        $this->onQueue('ai');
    }

    public function handle(TenantContext $context, AiProvider $provider, Credits $credits): void
    {
        $context->runForTenant($this->tenantId, fn () => $context->elevate(function () use ($provider, $credits): void {
            try {
                $answer = $provider->for($this->jobId)->ask(new Ask('TUTOR', $this->system, $this->text, QuestionShapes::object(['text' => ['type' => 'string']]), 6000));
            } catch (AiFailed $e) {
                $e->spent && $credits->note($this->jobId, 'TUTOR', $e->spent, TutorPrompts::VERSION);
                report($e);
                // De la cuenta de su institución tampoco se le habla: a la administración se lo dice su propia pantalla
                $credits->settle($this->jobId, [], null, self::FAILED);

                return;
            }
            $credits->note($this->jobId, 'TUTOR', $answer->spent, TutorPrompts::VERSION);
            $text = Prose::read($answer->data['text'] ?? null);
            $text === null ? $credits->settle($this->jobId, [], null, self::FAILED) : $credits->settle($this->jobId, ['QUESTION' => 1], ['text' => $text]);
        }));
    }

    public function failed(?Throwable $e): void
    {
        app(TenantContext::class)->runForTenant($this->tenantId, fn () => app(Credits::class)->settle($this->jobId, [], null, self::FAILED));
    }
}
