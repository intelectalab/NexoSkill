<?php

declare(strict_types=1);

namespace App\Modules\Ai\Domain;

/** Lo que falla en la cuenta de IA de la propia institución. Se dice como suyo: no es una falla de la plataforma. */
enum AccountProblem
{
    case Rejected;
    case NoFunds;
    case Busy;
    case NoModel;

    /** A quien estaba creando algo. */
    public function said(): string
    {
        return match ($this) {
            self::Rejected => 'La cuenta de IA de tu institución rechazó su llave. No es una falla de la plataforma: la administración puede cambiarla en «Conexiones».',
            self::NoFunds => 'La cuenta de IA de tu institución se quedó sin saldo. No es una falla de la plataforma: la administración debe recargarla con su proveedor.',
            self::Busy => 'La cuenta de IA de tu institución llegó a su límite de uso por ahora. No es una falla de la plataforma. Intenta en unos minutos.',
            self::NoModel => 'La cuenta de IA de tu institución no puede usar el modelo que escribe aquí. No es una falla de la plataforma: la administración debe revisarlo con su proveedor.',
        };
    }

    /** A quien administra, al guardar la llave. */
    public function onSave(): string
    {
        return match ($this) {
            self::Rejected => 'El proveedor no reconoce esta llave. Cópiala otra vez de tu cuenta.',
            self::NoFunds => 'La llave es correcta, pero tu cuenta no tiene saldo. Recárgala y vuelve a intentar.',
            self::Busy => 'Tu cuenta llegó a su límite de uso por ahora. Intenta en unos minutos.',
            self::NoModel => 'Tu cuenta no puede usar el modelo que escribe aquí. Revísalo con tu proveedor.',
        };
    }

    /** Lo que respondió el proveedor. Nulo: no es cosa de la cuenta. */
    public static function from(?int $status, string $detail): ?self
    {
        return match (true) {
            $status === 401 => self::Rejected,
            $status === 402, $status === 429 && preg_match('/insufficient_quota|credit_balance_exhausted|(spend|usage)_limit_exceeded/', $detail) === 1, $status === 400 && preg_match('/credit balance|usage limits?|billing/i', $detail) === 1 => self::NoFunds,
            $status === 403, $status === 404 => self::NoModel,
            $status === 429 => self::Busy,
            default => null,
        };
    }
}
