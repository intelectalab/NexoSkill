<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application\Contracts;

/** Deja escrito quién hizo qué. Cada acción nueva necesita su frase en AuditSentences. */
interface AuditTrail
{
    /** @param array<string, mixed> $changes  nunca contraseñas ni respuestas correctas */
    public function note(string $action, string $subjectType, ?string $subjectId, array $changes = []): void;
}
