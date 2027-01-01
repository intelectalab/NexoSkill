<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Conversación: se escucha un audio y se responde de una a ocho preguntas. */
final class AudioDialog implements Kind
{
    use Listening;
    use Questionnaire;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [...self::AUDIO_RULES, ...self::questionRules()],
            [...self::AUDIO_MESSAGES, ...self::QUESTION_MESSAGES]);
        [$questions, $answers, $feedback] = self::questions($clean, $ids);

        return new Built(['audio' => self::audio($clean), 'questions' => $questions],
            ['answers' => $answers, 'transcript' => self::text($clean['transcript'] ?? null)], $feedback);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['audio' => $prompt['audio'], 'questions' => self::questionsForm($prompt, $secret, $feedback), 'transcript' => $secret['transcript']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['audio' => $prompt['audio']['id'], 'questions' => self::questionsShown($prompt, $random)];
    }

    public function solution(array $secret): array
    {
        return ['answers' => $secret['answers'], 'transcript' => $secret['transcript']];
    }
}
