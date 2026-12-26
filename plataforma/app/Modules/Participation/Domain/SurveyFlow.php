<?php

declare(strict_types=1);

namespace App\Modules\Participation\Domain;

/**
 * Qué preguntas de una encuesta le tocan a una persona, según lo que va respondiendo.
 *
 * @phpstan-type Question array{id: string, kind: string, text: string, required: bool, options: list<array{id: string, text: string}>, rows?: list<array{id: string, text: string}>, page?: bool, hidden?: bool, if?: array{question: string, op: string, value: string|int}|null}
 */
final class SurveyFlow
{
    public const array KINDS = ['ONE', 'MANY', 'SCALE', 'STARS', 'YESNO', 'NPS', 'TABLE', 'ORDER', 'SHORT', 'TEXT', 'DATE', 'FILE'];

    /** Las que llevan opciones. */
    public const array WITH_OPTIONS = ['ONE', 'MANY', 'ORDER'];

    /** De las que puede depender otra: con opciones se compara cuál; con números, desde o hasta cuánto. */
    public const array NUMBERS = ['SCALE' => [1, 5], 'STARS' => [1, 5], 'NPS' => [0, 10]];

    /**
     * @param  list<Question>  $questions
     * @param  array<array-key, mixed>  $answers
     * @return list<Question>
     */
    public static function asked(array $questions, array $answers): array
    {
        $asked = [];
        foreach ($questions as $q) {
            $if = $q['if'] ?? null;
            // Si no le tocó la primera, tampoco la que depende de ella
            if (! ($q['hidden'] ?? false) && ($if === null || (isset($asked[$if['question']]) && self::holds($if, $answers[$if['question']] ?? null)))) {
                $asked[$q['id']] = $q;
            }
        }

        return array_values($asked);
    }

    /** @param array{question: string, op: string, value: string|int} $if */
    private static function holds(array $if, mixed $answer): bool
    {
        return match ($if['op']) {
            'MIN' => is_int($answer) && $answer >= $if['value'],
            'MAX' => is_int($answer) && $answer <= $if['value'],
            default => is_array($answer) ? in_array($if['value'], $answer, true) : $answer === $if['value'],
        };
    }
}
