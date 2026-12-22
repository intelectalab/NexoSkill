<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Pintar partes de una figura: importa cuántas, no cuáles. */
final class PaintParts implements Kind
{
    use Common;

    private const array MOST = ['bar' => 12, 'circle' => 12, 'grid' => 100];

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'shape' => ['required', 'in:bar,circle,grid'],
            'parts' => ['required', 'integer', 'between:2,100'],
            'needed' => ['required', 'integer', 'between:1,100'],
        ], ['shape.*' => 'Elige una figura.', 'parts.*' => 'De 2 a 100 partes.', 'needed.*' => 'Escribe cuántas se pintan.']);

        [$parts, $needed] = [(int) $clean['parts'], (int) $clean['needed']];
        if ($parts > self::MOST[$clean['shape']]) {
            self::fail('parts', 'Esta figura admite hasta '.self::MOST[$clean['shape']].' partes. Con más, usa la cuadrícula.');
        }
        if ($needed > $parts) {
            self::fail('needed', "La figura solo tiene $parts partes.");
        }

        return new Built(['shape' => $clean['shape'], 'parts' => $parts], ['needed' => $needed]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['shape' => $prompt['shape'], 'parts' => $prompt['parts'], 'needed' => $secret['needed']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['shape' => $prompt['shape'], 'parts' => $prompt['parts']];
    }

    public function read(array $prompt, array $response): ?array
    {
        $painted = $response['painted'] ?? [];
        if (! is_array($painted) || ! array_is_list($painted) || count($painted) !== count(array_unique($painted, SORT_REGULAR))
            || array_any($painted, fn (mixed $p): bool => ! is_int($p) || $p < 0 || $p >= $prompt['parts'])) {
            throw InvalidResponse::foreign();
        }

        return $painted === [] ? null : ['painted' => $painted];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return count($response['painted']) === $secret['needed'] ? 1 : 0;
    }

    public function solution(array $secret): array
    {
        return ['needed' => $secret['needed']];
    }
}
