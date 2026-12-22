<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Formula;
use App\Modules\Questions\Domain\FormulaError;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Relacionar textos con gráficos. Al alumno le llegan los puntos dibujados, nunca la fórmula de la curva. */
final class MatchCharts implements Kind
{
    use Common;

    private const int POINTS = 121;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'type' => ['required', 'in:curve,bars'],
            'size' => ['required', 'integer', 'in:5,10'],
            'pairs' => ['required', 'array', 'list', 'min:2', 'max:6'],
            'pairs.*.text' => ['required', 'string', 'max:200'],
            'pairs.*.data' => ['required', 'string', 'max:200'],
        ], ['type.*' => 'Elige qué gráficos son.', 'size.*' => 'Elige hasta dónde llegan los ejes.', 'pairs.*.text.*' => 'Escribe el texto.', 'pairs.*.data.*' => 'Escribe los datos del gráfico.', 'pairs.*' => 'Arma de 2 a 6 parejas.']);

        [$left, $charts, $pairs, $data] = [[], [], [], []];
        foreach (array_values($clean['pairs']) as $i => $pair) {
            [$l, $r] = [$ids->next(), $ids->next()];
            $left[] = ['id' => $l, 'text' => self::text($pair['text'])];
            $drawn = $clean['type'] === 'curve' ? self::curve($pair['data'], (int) $clean['size'], "pairs.$i.data") : self::bars($pair['data'], "pairs.$i.data");
            if (in_array($drawn, array_column($charts, 'heights'), true)) {
                self::fail("pairs.$i.data", 'Este gráfico sale igual que otro.');
            }
            $charts[] = ['id' => $r, 'heights' => $drawn];
            $pairs[$l] = $r;
            $data[$r] = trim($pair['data']);
        }
        self::distinct(array_column($left, 'text'), 'pairs.%d.text', 'Este texto está repetido.');
        usort($charts, fn (array $a, array $b): int => $a['id'] <=> $b['id']);

        return new Built(['type' => $clean['type'], 'size' => (int) $clean['size'], 'left' => $left, 'charts' => $charts], ['pairs' => $pairs, 'data' => $data]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['type' => $prompt['type'], 'size' => $prompt['size'],
            'pairs' => array_map(fn (array $l): array => ['text' => $l['text'], 'data' => $secret['data'][$secret['pairs'][$l['id']]]], $prompt['left'])];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['type' => $prompt['type'], 'size' => $prompt['size'],
            'left' => $random->shuffleArray(array_map(fn (array $l): array => ['id' => $l['id'], 'text' => $l['text']], $prompt['left'])),
            'charts' => $random->shuffleArray(array_map(fn (array $c): array => ['id' => $c['id'], 'heights' => $c['heights']], $prompt['charts']))];
    }

    public function read(array $prompt, array $response): ?array
    {
        $pairs = self::readMap($response['pairs'] ?? null, self::idsOf($prompt['left']), self::idsOf($prompt['charts']));

        return $pairs === null ? null : ['pairs' => $pairs];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return count(array_intersect_assoc($response['pairs'], $secret['pairs'])) / count($secret['pairs']);
    }

    public function solution(array $secret): array
    {
        return ['pairs' => $secret['pairs']];
    }

    /** @return list<float|null> la altura en cada punto del eje. Null donde no está definida */
    private static function curve(string $text, int $size, string $field): array
    {
        try {
            $formula = Formula::parse((string) preg_replace('/^\s*(?:y|f\(x\))\s*=/', '', $text), ['x']);
        } catch (FormulaError $e) {
            self::fail($field, $e->getMessage().' Escribe la curva con x, como x^2 - 1.');
        }
        $out = [];
        for ($i = 0; $i < self::POINTS; $i++) {
            $y = $formula->value(['x' => -$size + 2 * $size * $i / (self::POINTS - 1)]);
            // Lo que se sale del cuadro se corta un poco más afuera: así la línea llega hasta el borde
            $out[] = $y === null ? null : round(max(-3 * $size, min(3 * $size, $y)), 3);
        }
        if (count(array_filter($out, fn (?float $y): bool => $y !== null && abs($y) <= $size)) < 3) {
            self::fail($field, 'La curva queda fuera del cuadro.');
        }

        return $out;
    }

    /** @return list<float> */
    private static function bars(string $text, string $field): array
    {
        $values = array_map(trim(...), explode(',', $text));
        if (count($values) < 2 || count($values) > 8 || array_any($values, fn (string $v): bool => preg_match('/^\d{1,6}(\.\d{1,3})?$/', $v) !== 1)) {
            self::fail($field, 'Escribe de 2 a 8 números separados por comas, como 3, 5, 2.');
        }

        return array_map(floatval(...), $values);
    }
}
