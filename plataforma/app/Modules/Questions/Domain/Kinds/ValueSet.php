<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\ComplexText;
use App\Modules\Questions\Domain\Explains;
use App\Modules\Questions\Domain\FormulaError;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Raíces y números complejos: uno o varios valores, en cualquier orden. Escribir de más resta. */
final class ValueSet implements Explains, Kind
{
    use Common;
    use Nearly;
    use Varies;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            ...self::VARIABLE_RULES,
            'items' => ['required', 'array', 'list', 'min:1', 'max:6'],
            'items.*' => ['required', 'string', 'max:100'],
        ], [...self::VARIABLE_MESSAGES, 'items' => 'Escribe de 1 a 6 valores.', 'items.*' => 'Escribe este valor, como 3 o -1 + 2i.']);
        $varied = self::variants($clean, $ids);
        foreach ($varied['variables'] as $i => $v) {
            if (in_array($v['name'], ['i', 'j'], true)) {
                self::fail("variables.$i.name", 'Aquí «i» y «j» son la unidad imaginaria. Usa otra letra.');
            }
        }
        $items = array_map(trim(...), array_values($clean['items']));
        foreach ($varied['variants'] as $n => $variant) {
            $numbers = [];
            foreach ($items as $i => $text) {
                try {
                    $numbers[] = ComplexText::one($text, $variant['values']);
                } catch (FormulaError $e) {
                    self::fail("items.$i", $e->getMessage());
                }
            }
            $varied['variants'][$n]['numbers'] = $numbers;
        }

        return new Built([], [...$varied, 'items' => $items]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return [...self::variantsForm($secret), 'items' => $secret['items']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return [];
    }

    public function read(array $prompt, array $response): ?array
    {
        $text = $response['text'] ?? null;
        if ($text === null || (is_string($text) && trim($text) === '')) {
            return null;
        }
        if (! is_string($text) || mb_strlen($text) > 300) {
            throw InvalidResponse::foreign();
        }
        try {
            return ComplexText::list($text) === [] ? null : ['text' => trim($text)];
        } catch (FormulaError $e) {
            throw new InvalidResponse($e->getMessage().' Separa los valores con punto y coma. No gastaste el intento.');
        }
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        [$hits, $extra] = self::compare($secret, $response);

        return max(0, $hits - $extra) / count($secret['numbers']);
    }

    public function explain(array $prompt, array $secret, array $response): array
    {
        [$hits, $extra] = self::compare($secret, $response);

        return match (true) {
            $hits === 0 => [],
            $extra > 0 => ['Hay algún valor que no corresponde.'],
            default => ['Falta algún valor.'],
        };
    }

    public function solution(array $secret): array
    {
        return ['text' => implode(' ; ', array_map(ComplexText::show(...), $secret['numbers']))];
    }

    /**
     * @param  array<string, mixed>  $secret
     * @param  array<string, mixed>  $response
     * @return array{int, int} aciertos y sobrantes
     */
    private static function compare(array $secret, array $response): array
    {
        $left = $secret['numbers'];
        $given = ComplexText::list($response['text']);
        foreach ($given as $number) {
            $at = array_find_key($left, fn (array $n): bool => self::nearly($n[0], $number[0]) && self::nearly($n[1], $number[1]));
            if ($at !== null) {
                unset($left[$at]);
            }
        }
        $hits = count($secret['numbers']) - count($left);

        return [$hits, count($given) - $hits];
    }
}
