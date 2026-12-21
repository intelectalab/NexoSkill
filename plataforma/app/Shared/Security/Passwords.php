<?php

declare(strict_types=1);

namespace App\Shared\Security;

use Illuminate\Support\Facades\Hash;

final class Passwords
{
    /** De una contraseña al azar que nadie conoce, con el mismo costo que las reales. */
    private const string DECOY = '$argon2id$v=19$m=65536,t=4,p=1$V1VOYU9SVEdib0ZtNndBLw$irmdwDMPmJ5PMFld3UnRooN/gQEe4T3IbjSSlR+8MzA';

    /** Tarda lo mismo exista o no la cuenta: responder más rápido delataría cuáles existen. */
    public static function matches(string $plain, ?string $hash): bool
    {
        return Hash::check($plain, $hash ?? self::DECOY) && $hash !== null;
    }
}
