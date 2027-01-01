<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Game;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use Illuminate\Validation\Rule;
use Random\Engine\Mt19937;
use Random\Randomizer;

/**
 * Rompecabezas: una imagen partida que se vuelve a armar. Una pieza en la casilla equivocada no se queda.
 *
 * Es para practicar. El navegador recibe la imagen entera y, de cada pieza, qué parte muestra: sin eso no podría dibujarla.
 * Quien abra las herramientas del navegador puede deducir dónde va cada una. Por eso, como todo juego, no pone nota.
 */
final class Puzzle implements Game
{
    use Pictures, Played, Timed;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            ...self::pictureRules('image'),
            'size' => ['required', 'integer', 'between:3,5'],
            'show' => ['boolean'],
            'seconds' => ['nullable', Rule::in(self::SECONDS)],
        ], [
            'image.*' => 'Elige una imagen.',
            'size.*' => 'Elige en cuántas piezas se parte.',
            'seconds.*' => 'Elige el tiempo de la lista.',
        ]);
        $seconds = $clean['seconds'] ?? null;

        return new Built(['image' => self::needPicture($clean['image'] ?? null, 'image'), 'size' => (int) $clean['size'], 'show' => (bool) ($clean['show'] ?? true), 'seconds' => $seconds === null ? null : (int) $seconds], []);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['image' => $prompt['image'], 'size' => $prompt['size'], 'show' => $prompt['show'], 'seconds' => $prompt['seconds']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['image' => $prompt['image'], 'size' => $prompt['size'], 'show' => $prompt['show'], 'seconds' => $prompt['seconds']];
    }

    /** Las piezas se cuentan por su casilla, de izquierda a derecha y de arriba abajo. */
    public function start(array $secret, int $seed): array
    {
        return ['started' => null, 'placed' => [], 'misses' => 0, 'last' => null, 'over' => false];
    }

    public function move(array $prompt, array $secret, array $state, array $move, int $seed, int $now): array
    {
        if (($move['stop'] ?? false) === true) {
            return [...$state, 'over' => true];
        }
        if (self::waits($prompt, $state)) {
            return ($move['start'] ?? false) === true ? [...$state, 'started' => $now] : throw InvalidResponse::foreign();
        }
        $late = self::late($prompt, $state, $now);
        if ($late !== null && $late > self::GRACE) {
            return [...$state, 'over' => true];
        }
        $order = self::order($prompt, $seed);
        [$piece, $slot] = [$move['piece'] ?? null, $move['slot'] ?? null];
        if (! is_int($piece) || ! isset($order[$piece]) || ! is_int($slot) || $slot < 0 || $slot >= count($order) || in_array($piece, $state['placed'], true)) {
            throw InvalidResponse::foreign();
        }
        $right = $order[$piece] === $slot;
        $placed = $right ? [...$state['placed'], $piece] : $state['placed'];

        return [...$state, 'placed' => $placed, 'misses' => $state['misses'] + ($right ? 0 : 1), 'last' => ['piece' => $piece, 'slot' => $slot, 'right' => $right],
            'over' => count($placed) === count($order) || ($late !== null && $late >= 0)];
    }

    public function view(array $prompt, array $secret, array $state, int $seed, int $now): array
    {
        $waits = self::waits($prompt, $state);

        return [
            'waits' => $waits, 'placed' => count($state['placed']), 'misses' => $state['misses'], 'last' => $state['last'], 'left' => self::left($prompt, $state, $now),
            'pieces' => $waits ? [] : array_map(fn (int $home, int $piece): array => ['row' => intdiv($home, $prompt['size']), 'col' => $home % $prompt['size'], 'placed' => in_array($piece, $state['placed'], true)],
                $order = self::order($prompt, $seed), array_keys($order)),
        ];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return count($response['placed']) / $prompt['size'] ** 2;
    }

    public function solution(array $secret): array
    {
        return [];
    }

    /**
     * @param  array<string, mixed>  $prompt
     * @return list<int> de cada pieza, su casilla
     */
    private static function order(array $prompt, int $seed): array
    {
        $size = (int) $prompt['size'];

        return (new Randomizer(new Mt19937($seed)))->shuffleArray(range(0, $size * $size - 1));
    }
}
