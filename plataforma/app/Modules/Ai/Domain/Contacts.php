<?php

declare(strict_types=1);

namespace App\Modules\Ai\Domain;

/** Correos, teléfonos y números de documento: a la IA no le hacen falta y no llegan. */
final class Contacts
{
    public static function hide(string $text): string
    {
        return (string) preg_replace([
            '/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/u',
            // Con código de país, o de corrido desde 8 cifras, o como se dicta un celular
            '/\+\d[\d\s().-]{7,18}\d/',
            '/(?<![\d.,])\d{8,15}(?![\d]|[.,]\d)/',
            '/(?<![\d.,])9\d{2}[\s-]\d{3}[\s-]\d{3}(?![\d]|[.,]\d)/',
        ], '[…]', $text);
    }
}
