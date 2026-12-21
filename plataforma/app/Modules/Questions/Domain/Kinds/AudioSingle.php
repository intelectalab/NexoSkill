<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Escuchar y elegir: una opción múltiple que empieza con un audio. */
final class AudioSingle implements Kind
{
    use Listening;
    use OneCorrect {
        OneCorrect::present as private presentOptions;
    }

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, self::AUDIO_RULES, self::AUDIO_MESSAGES);
        [$options, $correct, $feedback] = self::readOne($content, $ids);

        return new Built(['audio' => self::audio($clean), 'options' => $options],
            ['correct' => $correct, 'transcript' => self::text($clean['transcript'] ?? null)], $feedback);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['audio' => $prompt['audio'], ...self::optionsForm($prompt, [$secret['correct']], $feedback), 'transcript' => $secret['transcript']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['audio' => $prompt['audio']['id'], ...$this->presentOptions($prompt, $secret, $random)];
    }

    public function solution(array $secret): array
    {
        return ['selected' => $secret['correct'], 'transcript' => $secret['transcript']];
    }
}
