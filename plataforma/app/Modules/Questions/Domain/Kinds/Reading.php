<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Lectura con preguntas: un texto y de una a ocho preguntas sobre él. */
final class Reading implements Kind
{
    use Questionnaire;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, ['passage' => ['required', 'string', 'max:12000'], ...self::questionRules()],
            ['passage.*' => 'Escribe la lectura, de hasta 12 000 letras.', ...self::QUESTION_MESSAGES]);
        [$questions, $answers, $feedback] = self::questions($clean, $ids);

        return new Built(['passage' => self::text($clean['passage']), 'questions' => $questions], ['answers' => $answers], $feedback);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['passage' => $prompt['passage'], 'questions' => self::questionsForm($prompt, $secret, $feedback)];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['passage' => $prompt['passage'], 'questions' => self::questionsShown($prompt, $random)];
    }

    public function solution(array $secret): array
    {
        return ['answers' => $secret['answers']];
    }
}
