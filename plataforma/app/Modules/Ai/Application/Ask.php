<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

/** Un pedido al modelo: qué hacer, con qué, y con qué forma tiene que responder. */
final readonly class Ask
{
    /**
     * @param  'WRITE'|'CHECK'|'READ'|'TUTOR'  $task
     * @param  array<string, mixed>  $schema  JSON Schema de la respuesta
     */
    public function __construct(public string $task, public string $system, public string $text, public array $schema, public int $maxTokens = 16000, public ?Attachment $file = null) {}
}
