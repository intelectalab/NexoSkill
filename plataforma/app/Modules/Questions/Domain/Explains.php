<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/** Un tipo que sabe decir dónde está el error, sin decir la respuesta. */
interface Explains
{
    /**
     * @param  array<string, mixed>  $prompt
     * @param  array<string, mixed>  $secret
     * @param  array<string, mixed>  $response
     * @return list<string>
     */
    public function explain(array $prompt, array $secret, array $response): array;
}
