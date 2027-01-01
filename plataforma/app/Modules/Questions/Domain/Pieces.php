<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/**
 * Un tipo donde cada pieza se coloca o se toca por separado: se puede decir cómo quedó una sola, con su retroalimentación.
 * Su identificador es también la clave de su mensaje.
 */
interface Pieces
{
    /**
     * ¿Va ahí? Null si esa pieza o ese lugar no son de esta pregunta.
     *
     * @param  array<string, mixed>  $prompt
     * @param  array<string, mixed>  $secret
     * @param  string  $target  vacío: solo se toca
     */
    public function fits(array $prompt, array $secret, string $piece, string $target): ?bool;

    /**
     * En cuántos lugares puede ir una pieza. Cero: solo se toca.
     *
     * @param  array<string, mixed>  $prompt
     */
    public function places(array $prompt): int;

    /**
     * Las piezas que quedaron donde no van.
     *
     * @param  array<string, mixed>  $prompt
     * @param  array<string, mixed>  $secret
     * @param  array<string, mixed>  $response  ya comprobada
     * @return list<string>
     */
    public function missed(array $prompt, array $secret, array $response): array;

    /**
     * Cómo se llama, para decir de cuál se habla. Vacío: es un dibujo o una foto.
     *
     * @param  array<string, mixed>  $prompt
     */
    public function nameOf(array $prompt, string $piece): string;
}
