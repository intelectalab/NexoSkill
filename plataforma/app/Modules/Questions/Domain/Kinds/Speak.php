<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use App\Modules\Questions\Domain\Reviewed;
use Illuminate\Support\Str;
use Random\Randomizer;

/** Hablar. El alumno se graba y el docente lo escucha y lo califica: ninguna máquina juzga su voz. */
final class Speak implements Kind, Reviewed
{
    use Criteria;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'text' => ['nullable', 'string', 'max:2000'],
            'max_seconds' => ['required', 'integer', 'between:10,300'],
            ...self::CRITERIA_RULES,
        ], [
            'text.*' => 'El texto para leer admite hasta 2000 letras.',
            'max_seconds.*' => 'De 10 a 300 segundos.',
            ...self::CRITERIA_MESSAGES,
        ]);
        $criteria = self::criteria($clean, $ids);

        return new Built(['text' => self::text($clean['text'] ?? null), 'max_seconds' => (int) $clean['max_seconds'], 'criteria' => $criteria], [],
            maxPoints: array_sum(array_column($criteria, 'points')));
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['text' => $prompt['text'], 'max_seconds' => $prompt['max_seconds'], 'criteria' => self::criteriaForm($prompt)];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['text' => $prompt['text'], 'max_seconds' => $prompt['max_seconds'], 'criteria' => self::criteriaShown($prompt)];
    }

    /** Que la grabación exista y sea suya lo comprueba RunActivity. */
    public function read(array $prompt, array $response): ?array
    {
        $recording = $response['recording'] ?? null;
        if ($recording === null || $recording === '') {
            return null;
        }

        return is_string($recording) && Str::isUuid($recording) ? ['recording' => $recording] : throw InvalidResponse::foreign();
    }

    public function solution(array $secret): array
    {
        return [];
    }
}
