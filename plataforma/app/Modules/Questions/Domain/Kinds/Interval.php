<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Explains;
use App\Modules\Questions\Domain\FormulaError;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\IntervalText;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Intervalo. Si los números están bien y solo falla si se incluyen, vale la mitad. */
final class Interval implements Explains, Kind
{
    use Common;
    use Formulas;
    use Nearly;
    use Varies;
    use WrongRows;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            ...self::VARIABLE_RULES,
            'low' => ['required', 'string', 'max:100'], 'high' => ['required', 'string', 'max:100'],
            'with_low' => ['boolean'], 'with_high' => ['boolean'],
            ...self::WRONG_RULES,
        ], [...self::VARIABLE_MESSAGES, ...self::WRONG_MESSAGES, 'low.*' => 'Escribe dónde empieza. Si no tiene comienzo, -inf.', 'high.*' => 'Escribe dónde termina. Si no tiene fin, inf.']);
        $varied = self::variants($clean, $ids);
        [$names, $rows] = [array_column($varied['variables'], 'name'), array_column($varied['variants'], 'values')];
        $ends = [];
        foreach (['low' => -1, 'high' => 1] as $key => $side) {
            $endless = IntervalText::endless($clean[$key]);
            if ($endless === -$side) {
                self::fail($key, $side === 1 ? 'El final es inf, sin el signo menos.' : 'El comienzo es -inf.');
            }
            $ends[$key] = $endless === null ? self::results($clean[$key], $names, $rows, $key) : array_fill(0, count($rows), null);
        }
        if ($ends['low'][0] === null && $ends['high'][0] === null) {
            self::fail('high', 'Escribe al menos un extremo con un número.');
        }
        foreach ($varied['variants'] as $n => $variant) {
            [$low, $high] = [$ends['low'][$n], $ends['high'][$n]];
            if ($low !== null && $high !== null && $low >= $high) {
                self::fail('high', 'Con algunos valores termina antes de empezar. Agrega una condición.');
            }
            $varied['variants'][$n]['interval'] = ['low' => $low, 'high' => $high, 'with_low' => $low !== null && ($clean['with_low'] ?? false), 'with_high' => $high !== null && ($clean['with_high'] ?? false)];
        }

        [$errors, $messages] = self::wrongRows($clean, $rows);
        foreach ($errors['errors'] ?? [] as $i => $text) {
            foreach ($varied['variants'] as $variant) {
                try {
                    $bad = IntervalText::read($text, $variant['values']);
                } catch (FormulaError $e) {
                    self::fail("wrong.$i.formula", $e->getMessage());
                }
                if (self::likeness($variant['interval'], $bad) === 1.0) {
                    self::isRight("wrong.$i.formula", count($rows));
                }
            }
        }

        return new Built([], [...$varied, ...$errors, 'low' => trim($clean['low']), 'high' => trim($clean['high']), 'with_low' => (bool) ($clean['with_low'] ?? false), 'with_high' => (bool) ($clean['with_high'] ?? false)], $messages);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return [...self::variantsForm($secret), 'low' => $secret['low'], 'high' => $secret['high'], 'with_low' => $secret['with_low'], 'with_high' => $secret['with_high'], ...self::wrongForm($secret, $feedback)];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return [];
    }

    public function read(array $prompt, array $response): ?array
    {
        $text = self::readFormula($response);
        if ($text === null) {
            return null;
        }
        try {
            IntervalText::read($text);
        } catch (FormulaError $e) {
            throw new InvalidResponse($e->getMessage().' No gastaste el intento.');
        }

        return ['text' => $text];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return self::likeness($secret['interval'], IntervalText::read($response['text']));
    }

    /**
     * 1 si es el mismo, 0.5 si solo cambia qué extremos se incluyen.
     *
     * @param  array{low: float|null, high: float|null, with_low: bool, with_high: bool}  $right
     * @param  array{low: float|null, high: float|null, with_low: bool, with_high: bool}  $given
     */
    private static function likeness(array $right, array $given): float
    {
        foreach (['low', 'high'] as $key) {
            if (($given[$key] === null) !== ($right[$key] === null) || ($given[$key] !== null && ! self::nearly((float) $right[$key], $given[$key]))) {
                return 0;
            }
        }

        return $given['with_low'] === $right['with_low'] && $given['with_high'] === $right['with_high'] ? 1 : 0.5;
    }

    public function mistakes(array $secret, array $response): array
    {
        $given = IntervalText::read($response['text']);

        return self::likeness($secret['interval'], $given) === 1.0 ? [] : self::firstWrong($secret, fn (string $text): bool => self::likeness(IntervalText::read($text, $secret['values']), $given) === 1.0);
    }

    public function explain(array $prompt, array $secret, array $response): array
    {
        return $this->grade($prompt, $secret, $response) > 0 ? ['Los números están bien. Revisa si cada extremo se incluye: con [ ] sí, con ( ) no.'] : [];
    }

    public function solution(array $secret): array
    {
        return ['text' => IntervalText::show($secret['interval'])];
    }
}
