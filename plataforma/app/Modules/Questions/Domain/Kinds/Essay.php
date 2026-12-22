<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use App\Modules\Questions\Domain\PlainText;
use App\Modules\Questions\Domain\Reviewed;
use App\Modules\Questions\Domain\Salvages;
use Random\Randomizer;

/** Respuesta abierta. La califica el docente con los criterios, que el alumno ve antes de escribir. */
final class Essay implements Kind, Reviewed, Salvages
{
    use Criteria;

    private const int MAX_LETTERS = 20000;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'min_words' => ['nullable', 'integer', 'between:1,2000'],
            'max_words' => ['nullable', 'integer', 'between:1,2000'],
            ...self::CRITERIA_RULES,
            'model_answer' => ['nullable', 'string', 'max:5000'],
        ], [
            'min_words.*' => 'Escribe un número de 1 a 2000, o déjalo vacío.',
            'max_words.*' => 'Escribe un número de 1 a 2000, o déjalo vacío.',
            ...self::CRITERIA_MESSAGES,
            'model_answer.*' => 'La respuesta modelo admite hasta 5000 letras.',
        ]);

        if (isset($clean['min_words'], $clean['max_words']) && $clean['max_words'] < $clean['min_words']) {
            self::fail('max_words', 'El máximo no puede ser menor que el mínimo.');
        }

        $criteria = self::criteria($clean, $ids);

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
            'criteria' => self::criteriaForm($prompt),
            'model_answer' => $secret['model_answer'],
        ];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['min_words' => $prompt['min_words'], 'max_words' => $prompt['max_words'],
            'criteria' => self::criteriaShown($prompt)];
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

    public function salvage(array $prompt, array $response): array
    {
        $text = is_string($response['text'] ?? null) ? mb_substr($response['text'], 0, self::MAX_LETTERS) : '';

        return [[...$prompt, 'min_words' => null, 'max_words' => null], ['text' => trim($text) === '' ? '—' : $text]];
    }

    public function solution(array $secret): array
    {
        return ['text' => $secret['model_answer']];
    }
}
