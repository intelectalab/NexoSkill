<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\Kind;

/** Opción múltiple. */
final class Single implements Kind
{
    use OneCorrect;

    public function build(array $content, Ids $ids): Built
    {
        [$options, $correct, $feedback] = self::readOne($content, $ids);

        return new Built(['options' => $options, ...self::order($content)], ['correct' => $correct], $feedback);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return self::optionsForm($prompt, [$secret['correct']], $feedback);
    }

    public function solution(array $secret): array
    {
        return ['selected' => $secret['correct']];
    }
}
