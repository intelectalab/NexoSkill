<?php

declare(strict_types=1);

namespace App\Shared\Security;

use Illuminate\Support\Facades\Cache;
use PragmaRX\Google2FA\Google2FA;

/** Códigos de 6 dígitos de una aplicación de autenticación (TOTP). */
final readonly class TwoFactor
{
    public function __construct(private Google2FA $totp) {}

    public function newSecret(): string
    {
        return $this->totp->generateSecretKey(32);
    }

    /** Imagen SVG con el código QR que lee la aplicación de autenticación. */
    public function qr(string $email, string $secret, string $issuer = 'NexoSkill'): string
    {
        return Qr::svg($this->totp->getQRCodeUrl($issuer, $email, $secret));
    }

    /** Cada código sirve una sola vez, aunque siga vigente. */
    public function verify(string $personId, string $secret, string $code): bool
    {
        // Con un «último uso» de 0 devuelve a qué intervalo de 30 segundos pertenece el código.
        $step = $this->totp->verifyKeyNewer($secret, $code, 0);

        return is_int($step) && Cache::add("totp:$personId:$step", true, 300);
    }
}
