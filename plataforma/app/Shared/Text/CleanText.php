<?php

declare(strict_types=1);

namespace App\Shared\Text;

use Illuminate\Foundation\Http\Middleware\TransformsRequest;

/** Lo que llega escrito no trae signos invisibles de control: rompen una búsqueda, un correo o una hoja de cálculo. */
final class CleanText extends TransformsRequest
{
    protected function transform($key, $value): mixed
    {
        return is_string($value) && ! str_contains((string) $key, 'password')
            ? (preg_replace('/[\x{0}-\x{8}\x{B}\x{C}\x{E}-\x{1F}\x{7F}\x{202A}-\x{202E}\x{2066}-\x{2069}]/u', '', $value) ?? $value) : $value;
    }
}
