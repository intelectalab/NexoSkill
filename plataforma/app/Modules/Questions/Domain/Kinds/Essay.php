<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use App\Modules\Questions\Domain\PlainText;
use Random\Randomizer;

/** Respuesta abierta. La califica el docente con los criterios, que el alumno ve antes de escribir. */
final class Essay implements Kind
{
    use Common;

    private const int MAX_LETTERS = 20000;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'min_words' => ['nullable', 'integer', 'between:1,2000'],
            'max_words' => ['nullable', 'integer', 'between:1,2000'],
            'criteria' => ['required', 'array', 'list', 'min:1', 'max:8'],
            'criteria.*.text' => ['required', 'string', 'max:300'],
            'criteria.*.points' => ['required', 'integer', 'between:1,20'],
            'model_answer' => ['nullable', 'string', 'max:5000'],
        ], [
            'min_words.*' => 'Escribe un número de 1 a 2000, o déjalo vacío.',
            'max_words.*' => 'Escribe un número de 1 a 2000, o déjalo vacío.',
            'criteria.*' => 'Escribe de 1 a 8 criterios.',
            'criteria.*.text.*' => 'Escribe qué vas a revisar.',
            'criteria.*.points.*' => 'De 1 a 20 puntos.',
            'model_answer.*' => 'La respuesta modelo admite hasta 5000 letras.',
        ]);

        if (isset($clean['min_words'], $clean['max_words']) && $clean['max_words'] < $clean['min_words']) {
            self::fail('max_words', 'El máximo no puede ser menor que el mínimo.');
        }

        $criteria = array_map(fn (array $c): array => ['id' => $ids->next(), 'text' => self::text($c['text']), 'points' => (int) $c['points']], array_values($clean['criteria']));

        return new Built([
            'min_words' => isset($clean['min_words']) ? (int) $clean['min_words'] : null,
            'max_words' => isset($clean['max_words']) ? (int) $clean['max_words'] : null,
            'criteria' => $criteria,
        ], ['model_answer' => self::text($clean['model_answer'] ?? null)], maxPoints: array_sum(array_column($criteria, 'points')));
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return [
            'min_words' => $prompt['min_words'], 'max_words' => $prompt['max_words'],
            'criteria' => array_map(fn (array $c): array => ['text' => $c['text'], 'points' => $c['points']], $prompt['criteria']),
            'model_answer' => $secret['model_answer'],
        ];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['min_words' => $prompt['min_words'], 'max_words' => $prompt['max_words'],
            'criteria' => array_map(fn (array $c): array => ['id' => $c['id'], 'text' => $c['text'], 'points' => $c['points']], $prompt['criteria'])];
    }

    public function read(array $prompt, array $response): ?array
    {
        $text = $response['text'] ?? null;
        if ($text === null || (is_string($text) && trim($text) === '')) {
            return null;
        }
        if (! is_string($text)) {
            throw InvalidResponse::foreign();
        }

        $words = PlainText::words($text);
        if ($prompt['min_words'] !== null && $words < $prompt['min_words']) {
            throw new InvalidResponse("Escribe al menos {$prompt['min_words']} palabras. Llevas $words.");
        }
        if (($prompt['max_words'] !== null && $words > $prompt['max_words']) || mb_strlen($text) > self::MAX_LETTERS) {
            throw new InvalidResponse('Tu respuesta es muy larga: acórtala.'.($prompt['max_words'] === null ? '' : " El máximo es {$prompt['max_words']} palabras y llevas $words."));
        }

        return ['text' => trim($text)];
    }

    public function grade(array $prompt, array $secret, array $response): ?float
    {
        return null;
    }

    public function solution(array $secret): array
    {
        return ['text' => $secret['model_answer']];
    }

    public function tries(array $prompt): int
    {
        return 1;
    }
}
