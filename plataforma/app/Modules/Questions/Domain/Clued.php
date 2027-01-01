<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/** Un tipo con pistas que pueden llevar una imagen: lo que se dice de ella no puede ser la respuesta. */
interface Clued
{
    /**
     * Qué no puede decir la descripción de la imagen de cada pista o ficha.
     *
     * @param  array<string, mixed>  $prompt
     * @param  array<string, mixed>  $secret
     * @return array<string, string> por su identificador
     */
    public function answers(array $prompt, array $secret): array;
}
