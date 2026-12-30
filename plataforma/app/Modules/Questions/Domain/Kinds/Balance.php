<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Cajas que pesan lo mismo y pesas de 1 en una balanza en equilibrio: cuánto pesa una caja. */
final class Balance implements Kind
{
    use Common;
    use Formulas;
    use WrongRows;

    public function build(array $content, Ids $ids): Built
    {
        $count = ['required', 'integer', 'between:0,12'];
        $weights = ['required', 'integer', 'between:0,30'];
        $clean = self::check($content, [
            'left' => ['required', 'array'], 'right' => ['required', 'array'],
            'left.boxes' => $count, 'left.weights' => $weights, 'right.boxes' => $count, 'right.weights' => $weights,
            ...self::WRONG_RULES,
        ], [...self::WRONG_MESSAGES, '*.boxes.*' => 'De 0 a 12 cajas.', '*.weights.*' => 'De 0 a 30 pesas.']);

        $side = fn (string $s): array => ['boxes' => (int) $clean[$s]['boxes'], 'weights' => (int) $clean[$s]['weights']];
        [$left, $right] = [$side('left'), $side('right')];
        $boxes = $left['boxes'] - $right['boxes'];
        $weights = $right['weights'] - $left['weights'];
        if ($boxes === 0) {
            self::fail('left.boxes', 'Los dos lados tienen las mismas cajas: no se puede saber cuánto pesa una.');
        }
        if ($weights % $boxes !== 0 || intdiv($weights, $boxes) < 1) {
            self::fail('left.weights', 'Así cada caja no pesa un número entero mayor que cero. Cambia las pesas.');
        }

        $value = intdiv($weights, $boxes);
        [$errors, $messages] = self::wrongRows($clean, [[]]);
        self::keepWrong($errors, [], [[]], fn (float $v): bool => abs($v - $value) < 1e-9);
        foreach ($errors['errors'] ?? [] as $i => $text) {
            $bad = self::wrongValue($text, []) ?? 0.0;
            if ($bad < 1 || $bad > 1000 || fmod($bad, 1) !== 0.0) {
                self::fail("wrong.$i.formula", 'Escribe un número entero de 1 a 1000.');
            }
        }

        return new Built(['left' => $left, 'right' => $right], ['value' => $value, ...$errors], $messages);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['left' => $prompt['left'], 'right' => $prompt['right'], ...self::wrongForm($secret, $feedback)];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['left' => $prompt['left'], 'right' => $prompt['right']];
    }

    public function read(array $prompt, array $response): ?array
    {
        $value = $response['value'] ?? null;
        if ($value === null || (is_string($value) && trim($value) === '')) {
            return null;
        }

        return is_int($value) && $value >= 0 && $value <= 1000 ? ['value' => $value] : throw InvalidResponse::foreign();
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return $response['value'] === $secret['value'] ? 1 : 0;
    }

    public function mistakes(array $secret, array $response): array
    {
        return $response['value'] === $secret['value'] ? [] : self::firstWrong($secret, fn (string $text): bool => (int) self::wrongValue($text, []) === $response['value']);
    }

    public function solution(array $secret): array
    {
        return ['value' => $secret['value']];
    }
}
