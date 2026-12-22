<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/**
 * Un tipo que califica el docente. Si el tiempo se acaba antes de llegar al mínimo pedido, lo escrito
 * no se pierde ni vale cero: el docente recibe lo que haya.
 */
interface Salvages
{
    /**
     * @param  array<string, mixed>  $prompt
     * @param  array<array-key, mixed>  $response
     * @return array{array<string, mixed>, array<array-key, mixed>} la pregunta sin sus mínimos, y la respuesta que cabe en ella
     */
    public function salvage(array $prompt, array $response): array;
}
