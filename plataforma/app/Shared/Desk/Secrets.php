<?php

declare(strict_types=1);

namespace App\Shared\Desk;

/** Una contraseña escrita en un ticket se tapa antes de guardarse: nadie que atiende la necesita. */
final class Secrets
{
    public static function hide(string $text): string
    {
        return (string) preg_replace('/\b((?:mi\s+)?(?:contrase(?:ñ|n)a|clave|password|pass)(?:\s+(?:es|actual|nueva))*\s*[:=]\s*|(?:mi\s+)?(?:contrase(?:ñ|n)a|clave|password)\s+(?:\p{L}+\s+)?es\s+)(?!•)(\S{4,})/iu', '$1••••••', $text);
    }
}
