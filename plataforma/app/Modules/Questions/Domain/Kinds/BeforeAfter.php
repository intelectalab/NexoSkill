<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Antes y después: dos imágenes del mismo lugar, una encima de la otra, y una pregunta sobre lo que cambió. */
final class BeforeAfter implements Kind
{
    use OneCorrect {
        OneCorrect::present as private presentOptions;
    }
    use Pictures;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            ...self::pictureRules('before.image'), 'before.label' => ['required', 'string', 'max:40'],
            ...self::pictureRules('after.image'), 'after.label' => ['required', 'string', 'max:40'],
        ], ['before.label.*' => 'Escribe cómo se llama esta imagen, en hasta 40 letras.', 'after.label.*' => 'Escribe cómo se llama esta imagen, en hasta 40 letras.']);
        $side = fn (string $name): array => ['image' => self::needPicture($clean[$name]['image'] ?? null, "$name.image"), 'label' => self::text($clean[$name]['label'])];
        [$before, $after] = [$side('before'), $side('after')];
        [$options, $correct, $feedback] = self::readOne($content, $ids);

        return new Built(['before' => $before, 'after' => $after, 'options' => $options], ['correct' => $correct], $feedback);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['before' => $prompt['before'], 'after' => $prompt['after'], ...self::optionsForm($prompt, [$secret['correct']], $feedback)];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['before' => $prompt['before'], 'after' => $prompt['after'], ...$this->presentOptions($prompt, $secret, $random)];
    }

    public function solution(array $secret): array
    {
        return ['selected' => $secret['correct']];
    }
}
