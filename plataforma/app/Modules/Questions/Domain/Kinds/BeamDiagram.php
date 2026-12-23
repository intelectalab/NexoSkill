<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Dibujar el diagrama de una viga apoyada en sus extremos: la fuerza cortante o el momento. Los valores los calcula el sistema. */
final class BeamDiagram implements Kind
{
    use Common;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'diagram' => ['required', 'in:shear,moment'],
            'length' => ['required', 'numeric', 'between:1,100'],
            'loads' => ['required', 'array', 'list', 'min:1', 'max:4'],
            'loads.*.at' => ['required', 'numeric', 'between:0,100'],
            'loads.*.force' => ['required', 'numeric', 'between:0.1,10000'],
        ], ['diagram.*' => 'Elige qué se dibuja.', 'length.*' => 'De 1 a 100 metros.', 'loads.*' => 'Coloca de 1 a 4 cargas.', 'loads.*.at.*' => 'Escribe a cuántos metros está.', 'loads.*.force.*' => 'Escribe la carga, en kN.']);
        $length = round((float) $clean['length'], 2);
        $loads = array_map(fn (array $l): array => ['at' => round((float) $l['at'], 2), 'force' => round((float) $l['force'], 2)], array_values($clean['loads']));
        foreach ($loads as $i => $load) {
            if ($load['at'] <= 0 || $load['at'] >= $length) {
                self::fail("loads.$i.at", 'Tiene que quedar entre los dos apoyos.');
            }
            if (array_search($load['at'], array_column($loads, 'at'), true) !== $i) {
                self::fail("loads.$i.at", 'Ya hay una carga ahí.');
            }
        }
        usort($loads, fn (array $a, array $b): int => $a['at'] <=> $b['at']);
        $levels = self::levels($clean['diagram'], $length, $loads);
        $peak = max(array_map(abs(...), $levels));
        $step = self::step($levels, $peak);

        return new Built(['diagram' => $clean['diagram'], 'length' => $length, 'loads' => $loads, 'step' => $step, 'max' => round($step * ceil(1.3 * $peak / $step), 4)], ['levels' => $levels]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['diagram' => $prompt['diagram'], 'length' => $prompt['length'], 'loads' => $prompt['loads']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['diagram' => $prompt['diagram'], 'length' => $prompt['length'], 'loads' => $prompt['loads'], 'step' => $prompt['step'], 'max' => $prompt['max']];
    }

    public function read(array $prompt, array $response): ?array
    {
        $levels = $response['levels'] ?? null;
        if ($levels === null) {
            return null;
        }
        if (! is_array($levels) || ! array_is_list($levels) || count($levels) !== count($prompt['loads']) + ($prompt['diagram'] === 'shear' ? 1 : 0)
            || array_any($levels, fn (mixed $v): bool => (! is_int($v) && ! is_float($v)) || abs($v) > $prompt['max'] + 1e-6)) {
            throw InvalidResponse::foreign();
        }

        return ['levels' => array_map(floatval(...), $levels)];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        // Si el valor no cae justo en una marca, vale la más cercana
        $hits = array_filter($secret['levels'], fn (float $v, int $i): bool => abs($v - $response['levels'][$i]) <= 0.51 * $prompt['step'], ARRAY_FILTER_USE_BOTH);

        return count($hits) / count($secret['levels']);
    }

    public function solution(array $secret): array
    {
        return ['levels' => $secret['levels']];
    }

    /**
     * @param  list<array{at: float, force: float}>  $loads
     * @return non-empty-list<float> la cortante en cada tramo, o el momento bajo cada carga
     */
    private static function levels(string $diagram, float $length, array $loads): array
    {
        $total = array_sum(array_column($loads, 'force'));
        $left = $total - array_sum(array_map(fn (array $l): float => $l['force'] * $l['at'], $loads)) / $length;
        $shear = [round($left, 4)];
        $moment = [];
        [$force, $sum, $from] = [$left, 0.0, 0.0];
        foreach ($loads as $load) {
            $sum += $force * ($load['at'] - $from);
            $moment[] = round($sum, 4);
            [$force, $from] = [$force - $load['force'], $load['at']];
            $shear[] = round($force, 4);
        }

        return $diagram === 'shear' || $moment === [] ? $shear : $moment;
    }

    /**
     * De cuánto en cuánto se mueve: 1, 2 o 5 por una potencia de diez. La más grande en la que caen todos los valores.
     *
     * @param  list<float>  $levels
     */
    private static function step(array $levels, float $peak): float
    {
        $power = (int) floor(log10($peak));
        $steps = [];
        foreach ([$power, $power - 1, $power - 2] as $p) {
            $steps = [...$steps, 5 * 10 ** $p, 2 * 10 ** $p, 10 ** $p];
        }
        $steps = array_values(array_filter($steps, fn (float|int $s): bool => $s <= $peak / 5 && $s >= $peak / 100));
        $exact = array_find($steps, fn (float|int $s): bool => array_all($levels, fn (float $v): bool => abs($v / $s - round($v / $s)) < 1e-6));

        return (float) ($exact ?? array_find($steps, fn (float|int $s): bool => $s <= $peak / 25) ?? $peak / 50);
    }
}
