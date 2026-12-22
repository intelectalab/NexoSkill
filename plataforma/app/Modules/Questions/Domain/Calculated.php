<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/**
 * Un tipo que necesita al servicio de matemática. No lo llama: dice qué hay que calcular y recibe los
 * resultados, así se prueba sin él. Quien lo llama es Application\Judge.
 *
 * Si el servicio no responde, no se guarda nada ni se gasta un intento.
 */
interface Calculated extends Kind
{
    /**
     * Al guardar. Cada clave es el campo del formulario donde se muestra el problema, si lo hay.
     *
     * @param  array<string, mixed>  $secret
     * @return array<string, array{string, array<string, mixed>}> [cálculo, datos]
     */
    public function toPrepare(array $secret): array;

    /**
     * @param  array<string, mixed>  $secret
     * @param  array<string, mixed>  $results
     * @return array<string, mixed> lo secreto, ya con las respuestas de cada variante
     */
    public function prepared(array $secret, array $results): array;

    /**
     * Al responder. Cada clave se antepone al mensaje si algo está mal escrito; puede ser vacía.
     *
     * @param  array<string, mixed>  $prompt
     * @param  array<string, mixed>  $secret
     * @param  array<string, mixed>  $response
     * @return array<string, array{string, array<string, mixed>}> [cálculo, datos]
     */
    public function toCheck(array $prompt, array $secret, array $response): array;

    /**
     * La respuesta, con lo que dijo el servicio. De ahí la corrige grade().
     *
     * @param  array<string, mixed>  $response
     * @param  array<string, mixed>  $results
     * @return array<string, mixed>
     *
     * @throws InvalidResponse si todavía no se puede corregir. No gasta el intento
     */
    public function checked(array $response, array $results): array;
}
