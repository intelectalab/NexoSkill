<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Throwable;

/** Escribe lo que la IA contesta en una conversación. Lo que lleva ya va sin nombres. */
final class AnswerChat implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public const string FAILED = 'No se pudo contestar. No se descontó nada. Escríbelo otra vez.';

    public const string ELSEWHERE = 'Solo puedo ayudarte con este curso.';

    public const string HELD = 'La respuesta tocaba algo que tu institución no permite aquí. No cuenta para tu mes. Pregúntale a tu docente.';

    /** Cuántas preguntas se pueden pedir de una vez, como en el banco. */
    private const array COUNTS = [3, 4, 6, 8];

    public int $timeout = 330;

    public int $tries = 1;

    public function __construct(public readonly string $tenantId, public readonly string $jobId, public readonly string $courseId, public readonly bool $forStaff, public readonly string $system, public readonly string $text)
    {
        $this->onConnection(config()->string('queue.long'));
        $this->onQueue('ai');
    }

    public function handle(TenantContext $context, AiProvider $provider, Credits $credits, ChatTurns $turns, StudentGuard $guard): void
    {
        $context->runForTenant($this->tenantId, fn () => $context->elevate(function () use ($provider, $credits, $turns, $guard): void {
            $text = ['text' => ['type' => 'string']];
            $schema = $this->forStaff ? [...$text, 'topic' => ['type' => 'string'], 'level' => ['type' => 'integer'], 'count' => ['type' => 'integer']] : ['in_course' => ['type' => 'boolean'], ...$text];
            $version = $this->forStaff ? TeacherPrompts::VERSION : TutorPrompts::VERSION;
            try {
                $answer = $provider->for($this->jobId)->ask(new Ask('TUTOR', $this->system, $this->text, QuestionShapes::object($schema), 6000));
            } catch (AiFailed $e) {
                $e->spent && $credits->note($this->jobId, 'TUTOR', $e->spent, $version);
                report($e);
                $this->close($credits, $turns, 'FAILED', $this->forStaff ? $e->said() : self::FAILED);

                return;
            }
            $credits->note($this->jobId, 'TUTOR', $answer->spent, $version);
            if (! $this->forStaff && ($answer->data['in_course'] ?? null) === false) {
                $this->close($credits, $turns, 'DONE', self::ELSEWHERE);

                return;
            }
            $said = Prose::read($answer->data['text'] ?? null, 1);
            match (true) {
                $said === null => $this->close($credits, $turns, 'FAILED', self::FAILED),
                ! $this->forStaff && $guard->blocks($said, $this->courseId) => $this->close($credits, $turns, 'BLOCKED', self::HELD),
                default => $this->close($credits, $turns, 'DONE', $said, $this->forStaff ? self::questions($answer->data) : null),
            };
        }));
    }

    /**
     * Solo se cobra lo contestado, y lo dicho no se copia en el pedido: se borra con la conversación.
     *
     * @param  'DONE'|'FAILED'|'BLOCKED'  $state
     * @param  array{topic: string, level: int, count: int}|null  $questions
     */
    private function close(Credits $credits, ChatTurns $turns, string $state, string $text, ?array $questions = null): void
    {
        $credits->settle($this->jobId, $state === 'DONE' ? ['QUESTION' => 1] : [], null);
        $turns->answer($this->jobId, $state, $text, $questions);
    }

    /**
     * Las preguntas que propone preparar. Las escribe el mismo pedido del banco, y las revisa quien enseña antes de guardarlas.
     *
     * @param  array<string, mixed>  $data
     * @return array{topic: string, level: int, count: int}|null
     */
    private static function questions(array $data): ?array
    {
        $topic = Prose::line($data['topic'] ?? null, 140);
        if ($topic === '') {
            return null;
        }
        $wanted = is_int($data['count'] ?? null) ? $data['count'] : 4;

        return ['topic' => $topic, 'level' => min(5, max(1, is_int($data['level'] ?? null) ? $data['level'] : 2)), 'count' => array_find(self::COUNTS, fn (int $n): bool => $n >= $wanted) ?? 8];
    }

    public function failed(?Throwable $e): void
    {
        $context = app(TenantContext::class);
        $context->runForTenant($this->tenantId, fn () => $context->elevate(fn () => $this->close(app(Credits::class), app(ChatTurns::class), 'FAILED', self::FAILED)));
    }
}
