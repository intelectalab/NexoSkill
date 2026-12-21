<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

use Illuminate\Validation\ValidationException;
use Random\Randomizer;

/**
 * Un tipo de actividad: el único lugar que sabe cómo se arma, se muestra y se corrige.
 * Quien agrega un tipo escribe esta clase, su formulario y su vista; lo demás ya funciona.
 *
 * «prompt» es lo que puede ver el alumno; «secret», lo que no sale del servidor antes de tiempo.
 */
interface Kind
{
    /**
     * Valida lo que escribió el docente y separa lo visible de lo secreto.
     *
     * @param  array<string, mixed>  $content
     *
     * @throws ValidationException con los campos en «content.…»
     */
    public function build(array $content, Ids $ids): Built;

    /**
     * El camino de vuelta: de lo guardado a lo que muestra el formulario.
     *
     * @param  array<string, mixed>  $prompt
     * @param  array<string, mixed>  $secret
     * @param  array<string, string>  $feedback
     * @return array<string, mixed>
     */
    public function form(array $prompt, array $secret, array $feedback): array;

    /**
     * Lo que recibe el alumno, ya barajado. Se arma campo por campo: nada pasa sin estar nombrado aquí.
     *
     * @param  array<string, mixed>  $prompt
     * @param  array<string, mixed>  $secret
     * @return array<string, mixed>
     */
    public function present(array $prompt, array $secret, Randomizer $random): array;

    /**
     * Revisa lo que envió el navegador. Null si no respondió nada.
     *
     * @param  array<string, mixed>  $prompt
     * @param  array<array-key, mixed>  $response
     * @return array<string, mixed>|null
     *
     * @throws InvalidResponse si no corresponde a esta pregunta. No gasta el intento
     */
    public function read(array $prompt, array $response): ?array;

    /**
     * De 0 a 1. Null si la califica el docente.
     *
     * @param  array<string, mixed>  $prompt
     * @param  array<string, mixed>  $secret
     * @param  array<string, mixed>  $response  ya revisada por read()
     */
    public function grade(array $prompt, array $secret, array $response): ?float;

    /**
     * Lo que eligió mal, para explicarle ese error y no otro.
     *
     * @param  array<string, mixed>  $secret
     * @param  array<string, mixed>  $response
     * @return list<string>
     */
    public function mistakes(array $secret, array $response): array;

    /**
     * La respuesta correcta, para mostrarla al cerrar la pregunta.
     *
     * @param  array<string, mixed>  $secret
     * @return array<string, mixed>
     */
    public function solution(array $secret): array;

    /**
     * Cuántas veces puede responder. Una sola si fallar ya dice cuál era la correcta.
     *
     * @param  array<string, mixed>  $prompt
     */
    public function tries(array $prompt): int;
}
