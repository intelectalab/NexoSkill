<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Said;
use Random\Randomizer;

/** Varias preguntas de opción múltiple sobre un mismo texto o audio. Vale lo que acierta. */
trait Questionnaire
{
    use Common;

    private const array QUESTION_RULES = [
        'questions' => ['required', 'array', 'list', 'min:1', 'max:8'],
        'questions.*.text' => ['required', 'string', 'max:500'],
        'questions.*.options' => ['required', 'array', 'list', 'min:2', 'max:5'],
        'questions.*.options.*.text' => ['required', 'string', 'max:300'],
        'questions.*.options.*.correct' => ['boolean'],
    ];

    /** @return array<string, list<mixed>> */
    private static function questionRules(): array
    {
        return [...self::QUESTION_RULES, 'questions.*.feedback' => ['nullable', 'string', Said::upTo()]];
    }

    private const array QUESTION_MESSAGES = [
        'questions.*' => 'Escribe de 1 a 8 preguntas.',
        'questions.*.text.*' => 'Escribe esta pregunta, de hasta 500 letras.',
        'questions.*.feedback.*' => 'La retroalimentación admite hasta 500 letras.',
        'questions.*.options.*' => 'Escribe de 2 a 5 opciones.',
        'questions.*.options.*.text.*' => 'Escribe esta opción, de hasta 300 letras.',
    ];

    /**
     * @param  array<string, mixed>  $clean
     * @return array{list<array<string, mixed>>, array<string, string>, array<string, string>} preguntas, correctas y mensajes
     */
    private static function questions(array $clean, Ids $ids): array
    {
        $questions = $answers = $feedback = [];
        foreach ($clean['questions'] as $i => $row) {
            $id = $ids->next();
            $options = $correct = [];
            foreach ($row['options'] as $option) {
                $options[] = ['id' => $ids->next(), 'text' => self::text($option['text'])];
                if ($option['correct'] ?? false) {
                    $correct[] = $options[count($options) - 1]['id'];
                }
            }
            self::distinct(array_column($options, 'text'), "questions.$i.options.%d.text", 'Esta opción está repetida.');
            if (count($correct) !== 1) {
                self::fail("questions.$i.options", 'Marca cuál es la correcta.');
            }
            $questions[] = ['id' => $id, 'text' => self::text($row['text']), 'options' => $options];
            $answers[$id] = $correct[0];
            if (self::text($row['feedback'] ?? null) !== '') {
                $feedback[$id] = self::text($row['feedback']);
            }
        }

        return [$questions, $answers, $feedback];
    }

    /**
     * @param  array<string, mixed>  $prompt
     * @param  array<string, mixed>  $secret
     * @param  array<string, string>  $feedback
     * @return list<array<string, mixed>>
     */
    private static function questionsForm(array $prompt, array $secret, array $feedback): array
    {
        return array_map(fn (array $q): array => [
            'text' => $q['text'], 'feedback' => $feedback[$q['id']] ?? '',
            'options' => array_map(fn (array $o): array => ['text' => $o['text'], 'correct' => $o['id'] === $secret['answers'][$q['id']]], $q['options']),
        ], array_values($prompt['questions']));
    }

    /**
     * @param  array<string, mixed>  $prompt
     * @return list<array<string, mixed>>
     */
    private static function questionsShown(array $prompt, Randomizer $random): array
    {
        return array_map(fn (array $q): array => ['id' => $q['id'], 'text' => $q['text'],
            'options' => array_map(fn (array $o): array => ['id' => $o['id'], 'text' => $o['text']], $random->shuffleArray($q['options']))], array_values($prompt['questions']));
    }

    public function read(array $prompt, array $response): ?array
    {
        $answers = $response['answers'] ?? [];
        if ($answers === []) {
            return null;
        }
        if (! is_array($answers)) {
            throw InvalidResponse::foreign();
        }
        $known = array_column($prompt['questions'], 'options', 'id');
        foreach ($answers as $question => $option) {
            if (! isset($known[$question]) || ! in_array($option, self::idsOf($known[$question]), true)) {
                throw InvalidResponse::foreign();
            }
        }

        return ['answers' => $answers];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return 1 - count($this->mistakes($secret, $response)) / count($secret['answers']);
    }

    public function mistakes(array $secret, array $response): array
    {
        return array_values(array_diff(array_map(strval(...), array_keys($secret['answers'])), array_keys(array_intersect_assoc($response['answers'], $secret['answers']))));
    }

    public function tries(array $prompt): int
    {
        return count($prompt['questions']) > 1 || count($prompt['questions'][0]['options']) > 2 ? 2 : 1;
    }
}
