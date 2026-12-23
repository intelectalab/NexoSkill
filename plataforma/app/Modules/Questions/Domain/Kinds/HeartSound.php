<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Heartbeat;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Escuchar el corazón y elegir. El sonido lo hace el navegador: no necesita un archivo. */
final class HeartSound implements Kind
{
    use OneCorrect {
        present as private presentOptions;
    }

    private const int BEATS = 9;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, ['rhythm' => ['required', 'in:regular,irregular'], 'rate' => ['required', 'integer', 'between:35,180']],
            ['rhythm.*' => 'Elige cómo late.', 'rate.*' => 'De 35 a 180 latidos por minuto.']);
        [$options, $correct, $feedback] = self::readOne($content, $ids);

        return new Built(['options' => $options], ['correct' => $correct, 'rhythm' => $clean['rhythm'], 'rate' => (int) $clean['rate']], $feedback);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['rhythm' => $secret['rhythm'], 'rate' => $secret['rate'], ...self::optionsForm($prompt, [$secret['correct']], $feedback)];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['gaps' => Heartbeat::gaps($secret['rhythm'] === 'regular', $secret['rate'], self::BEATS), ...$this->presentOptions($prompt, $secret, $random)];
    }

    public function solution(array $secret): array
    {
        return ['selected' => $secret['correct']];
    }
}
