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
 * Contrarreloj de cálculo. El servidor inventa cada operación, lleva el reloj y ajusta la dificultad:
 * tres aciertos seguidos la suben y un error la baja.
 */
final class TimeAttack implements Game
{
    use Played;

    private const int MAX_LEVEL = 6;

    /** Lo que tarda en llegar una respuesta enviada en el último instante. */
    private const int GRACE = 1500;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'operations' => ['required', 'array', 'list', 'min:1', 'max:4'],
            'operations.*' => [Rule::in(['add', 'subtract', 'multiply', 'divide']), 'distinct'],
            'level' => ['required', 'integer', 'between:1,3'],
            'seconds' => ['required', 'integer', 'between:20,300'],
            'goal' => ['required', 'integer', 'between:3,60'],
        ], [
            'operations.*' => 'Elige al menos una operación.',
            'level.*' => 'Elige con qué dificultad empieza.',
            'seconds.*' => 'De 20 a 300 segundos.',
            'goal.*' => 'De 3 a 60 aciertos.',
        ]);

        return new Built(['operations' => array_values($clean['operations']), 'level' => (int) $clean['level'], 'seconds' => (int) $clean['seconds'], 'goal' => (int) $clean['goal']], []);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['operations' => $prompt['operations'], 'level' => $prompt['level'], 'seconds' => $prompt['seconds'], 'goal' => $prompt['goal']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['seconds' => $prompt['seconds'], 'goal' => $prompt['goal']];
    }

    public function start(array $secret, int $seed): array
    {
        return ['started' => null, 'asked' => 0, 'level' => 0, 'streak' => 0, 'hits' => 0, 'misses' => 0, 'last' => null, 'over' => false];
    }

    public function move(array $prompt, array $secret, array $state, array $move, int $seed, int $now): array
    {
        if ($state['started'] === null) {
            // El reloj arranca cuando el alumno dice, no al abrir la página
            return ($move['start'] ?? false) === true ? [...$state, 'started' => $now, 'level' => $prompt['level']] : throw InvalidResponse::foreign();
        }
        $late = $now - $state['started'] - 1000 * $prompt['seconds'];
        if (($move['stop'] ?? false) === true || $late > self::GRACE) {
            return [...$state, 'over' => true];
        }
        $value = $move['value'] ?? null;
        if (! is_int($value)) {
            throw InvalidResponse::foreign();
        }

        [$text, $answer] = self::operation($prompt, $state, $seed);
        $right = $value === $answer;
        $streak = $right ? $state['streak'] + 1 : 0;
        $level = $state['level'] + ($right ? ($streak === 3 ? 1 : 0) : -1);

        return [...$state, 'asked' => $state['asked'] + 1, 'level' => max(1, min(self::MAX_LEVEL, $level)), 'streak' => $streak % 3,
            'hits' => $state['hits'] + ($right ? 1 : 0), 'misses' => $state['misses'] + ($right ? 0 : 1),
            'last' => ['text' => $text, 'answer' => $answer, 'right' => $right], 'over' => $late >= 0];
    }

    public function view(array $prompt, array $secret, array $state, int $seed, int $now): array
    {
        $running = $state['started'] !== null && ! $state['over'];

        return ['hits' => $state['hits'], 'misses' => $state['misses'], 'level' => $state['level'], 'last' => $state['last'],
            'operation' => $running ? self::operation($prompt, $state, $seed)[0] : null,
            'left' => $running ? max(0, $state['started'] + 1000 * $prompt['seconds'] - $now) : null];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return min(1, $response['hits'] / $prompt['goal']);
    }

    public function solution(array $secret): array
    {
        return [];
    }

    /**
     * La operación que toca. Sale de la semilla y del turno, así que no hace falta guardarla.
     *
     * @param  array<string, mixed>  $prompt
     * @param  array<string, mixed>  $state
     * @return array{string, int}
     */
    private static function operation(array $prompt, array $state, int $seed): array
    {
        $random = new Randomizer(new Mt19937(crc32("$seed:{$state['asked']}")));
        $level = $state['level'];
        $kind = $prompt['operations'][$random->getInt(0, count($prompt['operations']) - 1)];
        [$a, $b] = in_array($kind, ['multiply', 'divide'], true)
            ? [$random->getInt(2, 3 + 2 * $level), $random->getInt(2, 4 + $level)]
            : [$random->getInt(1, 10 * $level), $random->getInt(1, 10 * $level)];

        return match ($kind) {
            'add' => ["$a + $b", $a + $b],
            'subtract' => [max($a, $b).' − '.min($a, $b), abs($a - $b)],
            'multiply' => ["$a × $b", $a * $b],
            default => [$a * $b." ÷ $a", $b],
        };
    }
}
