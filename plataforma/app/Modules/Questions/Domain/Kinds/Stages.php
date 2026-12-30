<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Explains;
use App\Modules\Questions\Domain\Formula;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use App\Modules\Questions\Domain\Variants;
use Random\Randomizer;

/**
 * Un problema por etapas. La fórmula de una etapa puede usar los resultados anteriores: r1, r2… Si el
 * alumno arrastra un error pero después procede bien, esa etapa vale la mitad.
 */
final class Stages implements Explains, Kind
{
    use Amounts;
    use Common;
    use Formulas;
    use PartMistakes;
    use Varies;
    use WrongRows;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            ...self::VARIABLE_RULES,
            'stages' => ['required', 'array', 'list', 'min:2', 'max:8'],
            'stages.*.text' => ['required', 'string', 'max:500'],
            ...self::amountRules('stages.*.'),
            ...self::inside('stages.*.', self::WRONG_RULES),
        ], [...self::VARIABLE_MESSAGES, 'stages.*.text.*' => 'Escribe qué se pide en esta etapa.', ...self::amountMessages('stages.*.'), ...self::inside('stages.*.', self::WRONG_MESSAGES), 'stages.*' => 'Escribe de 2 a 8 etapas.']);

        $varied = self::variants($clean, $ids);
        $names = array_column($varied['variables'], 'name');
        $rows = array_column($varied['variants'], 'values');
        $texts = $rows;
        [$shown, $hidden, $messages] = [[], [], []];
        foreach (array_values($clean['stages']) as $i => $stage) {
            $problem = Variants::problem($stage['text'], $texts);
            if ($problem !== null) {
                self::fail("stages.$i.text", $problem);
            }
            $amount = self::amount($stage, $ids, "stages.$i.");
            $id = $ids->next();
            [$errors, $said] = self::wrongRows($stage, $texts, "stages.$i.", $id);
            $messages = [...$messages, ...$said];
            $answers = self::results($amount['secret']['formula'], $names, $rows, "stages.$i.formula");
            self::keepWrong($errors, $names, $rows, fn (float $v, int $n): bool => abs($v - $answers[$n]) <= self::allowed($answers[$n], $amount['secret']), "stages.$i.");
            foreach ($answers as $n => $answer) {
                $varied['variants'][$n]['answers'][$i] = $answer;
                $rows[$n]['r'.($i + 1)] = $answer;
            }
            $names[] = 'r'.($i + 1);
            $shown[] = ['id' => $id, 'text' => self::text($stage['text']), ...$amount['prompt']];
            $hidden[] = [...$amount['secret'], ...$errors];
        }
        if ($messages !== []) {
            $hidden = array_map(fn (array $h, array $s): array => [...$h, 'id' => $s['id']], $hidden, $shown);
        }

        return new Built(['stages' => $shown], ['stages' => $hidden, ...$varied], $messages);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return [...self::variantsForm($secret),
            'stages' => array_map(fn (array $p, array $s): array => ['text' => $p['text'], ...self::amountForm($s), ...self::wrongForm($s, $feedback, $p['id'])], $prompt['stages'], $secret['stages'])];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['stages' => array_map(fn (array $s): array => ['id' => $s['id'], 'text' => $s['text'], 'unit' => $s['unit'], 'units' => $random->shuffleArray($s['units'])], $prompt['stages'])];
    }

    public function read(array $prompt, array $response): ?array
    {
        $given = $response['stages'] ?? [];
        if (! is_array($given) || array_diff(array_keys($given), self::idsOf($prompt['stages'])) !== []) {
            throw InvalidResponse::foreign();
        }
        $out = [];
        foreach ($prompt['stages'] as $i => $stage) {
            try {
                $amount = self::readAmount($stage, $given[$stage['id']] ?? null);
            } catch (InvalidResponse $e) {
                throw new InvalidResponse('Etapa '.($i + 1).": {$e->getMessage()}");
            }
            if ($amount !== null) {
                $out[$stage['id']] = $amount;
            }
        }

        return $out === [] ? null : ['stages' => $out];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return array_sum($this->scores($prompt, $secret, $response)) / count($prompt['stages']);
    }

    public function mistakes(array $secret, array $response): array
    {
        // Sin errores típicos no se guardó de quién es cada etapa
        return isset($secret['stages'][0]['id'])
            ? self::partMistakes($secret['stages'], $secret['answers'], $secret['values'], $response['stages'], $this->scores(['stages' => $secret['stages']], $secret, $response)) : [];
    }

    public function explain(array $prompt, array $secret, array $response): array
    {
        $scores = $this->scores($prompt, $secret, $response);
        $wrong = array_map(fn (int $i): int => $i + 1, array_keys($scores, 0.0, true));
        $carried = array_map(fn (int $i): int => $i + 1, array_keys($scores, 0.5, true));

        return [
            ...($wrong === [] ? [] : ['Revisa '.(count($wrong) === 1 ? 'la etapa ' : 'las etapas ').self::enumerate($wrong).'.']),
            ...($carried === [] ? [] : ['Procediste bien con un valor anterior errado en '.(count($carried) === 1 ? 'la etapa ' : 'las etapas ').self::enumerate($carried).'.']),
        ];
    }

    public function solution(array $secret): array
    {
        return ['stages' => array_map(fn (array $s, float $answer): string => self::amountText($answer, $s['unit']), $secret['stages'], $secret['answers'])];
    }

    /**
     * @param  array<string, mixed>  $prompt
     * @param  array<string, mixed>  $secret
     * @param  array<string, mixed>  $response
     * @return list<float> 1, 0.5 o 0 por etapa
     */
    private function scores(array $prompt, array $secret, array $response): array
    {
        $names = [...array_map(strval(...), array_keys($secret['values'])), ...array_map(fn (int $n): string => "r$n", range(1, count($prompt['stages'])))];
        // Con lo que el alumno puso en las etapas anteriores, no con lo que debía salir
        $own = $secret['values'];
        $out = [];
        foreach ($prompt['stages'] as $i => $stage) {
            $rules = $secret['stages'][$i];
            $given = $response['stages'][$stage['id']] ?? null;
            $follows = $given === null ? null : Formula::parse($rules['formula'], $names)->value($own);
            $out[] = match (true) {
                $given === null => 0.0,
                self::amountRight($secret['answers'][$i], $rules, $given) => 1.0,
                $follows !== null && self::amountRight($follows, $rules, $given) => 0.5,
                default => 0.0,
            };
            $own['r'.($i + 1)] = $given === null ? NAN : self::amountsIn($rules['unit'], $given)[0];
        }

        return $out;
    }
}
