<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use App\Modules\Questions\Domain\PlainText;
use Random\Randomizer;

/** Respuesta corta. Salvo que el docente pida lo contrario, no importan mayúsculas ni tildes. */
final class ShortText implements Kind
{
    use Common;

    private const int MAX = 100;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'accepted' => ['required', 'array', 'list', 'min:1', 'max:10'],
            'accepted.*' => ['required', 'string', 'max:'.self::MAX],
            'case_sensitive' => ['boolean'],
            'accent_sensitive' => ['boolean'],
        ], ['accepted.required' => 'Escribe al menos una respuesta válida.', 'accepted.max' => 'Escribe hasta 10 respuestas válidas.', 'accepted.*' => 'Escribe esta respuesta o quítala. Admite hasta 100 letras.']);

        return new Built(['max_length' => self::MAX], [
            'accepted' => array_map(self::text(...), array_values($clean['accepted'])),
            'case_sensitive' => (bool) ($clean['case_sensitive'] ?? false),
            'accent_sensitive' => (bool) ($clean['accent_sensitive'] ?? false),
        ]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['accepted' => $secret['accepted'], 'case_sensitive' => $secret['case_sensitive'], 'accent_sensitive' => $secret['accent_sensitive']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['max_length' => $prompt['max_length']];
    }

    public function read(array $prompt, array $response): ?array
    {
        $text = $response['text'] ?? null;
        if ($text === null || (is_string($text) && trim($text) === '')) {
            return null;
        }

        return is_string($text) && mb_strlen($text) <= $prompt['max_length'] ? ['text' => trim($text)] : throw InvalidResponse::foreign();
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        foreach ($secret['accepted'] as $accepted) {
            if (PlainText::same($accepted, $response['text'], $secret['case_sensitive'], $secret['accent_sensitive'])) {
                return 1;
            }
        }

        return 0;
    }

    public function solution(array $secret): array
    {
        return ['texts' => $secret['accepted']];
    }
}
