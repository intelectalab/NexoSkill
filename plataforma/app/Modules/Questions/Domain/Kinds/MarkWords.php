<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use App\Modules\Questions\Domain\PlainText;
use Random\Randomizer;

/** Marcar palabras. El docente encierra entre corchetes las que hay que tocar. Cada error descuenta un acierto. */
final class MarkWords implements Kind
{
    use Common;

    private const int MAX_WORDS = 300;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, ['text' => ['required', 'string', 'max:4000']], ['text.*' => 'Escribe el texto, de hasta 4000 letras.']);

        $tokens = $marked = [];
        $words = 0;
        foreach (self::brackets($clean['text'], 'text') as $i => $part) {
            $at = 0;
            preg_match_all(PlainText::WORD, $part, $found, PREG_OFFSET_CAPTURE);
            if ($i % 2 === 1 && $found[0] === []) {
                self::fail('text', 'Cada par de corchetes lleva una palabra dentro: [palabra].');
            }
            // Palabra por palabra: si «[buenos días]» fuera una sola ficha, se notaría que hay que marcarla
            foreach ($found[0] as [$word, $offset]) {
                $tokens[] = substr($part, $at, $offset - $at);
                $tokens[] = ['id' => $id = $ids->next(), 'text' => $word];
                $at = $offset + strlen($word);
                $words++;
                if ($i % 2 === 1) {
                    $marked[] = $id;
                }
            }
            $tokens[] = substr($part, $at);
        }

        match (true) {
            $marked === [] => self::fail('text', 'Encierra entre corchetes las palabras que hay que marcar: [palabra].'),
            count($marked) > 30 => self::fail('text', 'Marca hasta 30 palabras.'),
            $words > self::MAX_WORDS => self::fail('text', 'Acorta el texto: hasta 300 palabras.'),
            $words === count($marked) => self::fail('text', 'Deja al menos una palabra sin marcar.'),
            default => null,
        };

        return new Built(['tokens' => self::joined($tokens), 'total' => count($marked)], ['marked' => $marked]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['text' => implode('', array_map(fn (string|array $t): string => match (true) {
            is_string($t) => $t,
            in_array($t['id'], $secret['marked'], true) => "[{$t['text']}]",
            default => $t['text'],
        }, $prompt['tokens']))];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['total' => $prompt['total'], 'tokens' => array_map(fn (string|array $t): string|array => is_string($t) ? $t : ['id' => $t['id'], 'text' => $t['text']], $prompt['tokens'])];
    }

    public function read(array $prompt, array $response): ?array
    {
        $marked = $response['marked'] ?? [];
        if ($marked === []) {
            return null;
        }
        $known = array_column(array_filter($prompt['tokens'], is_array(...)), 'id');
        if (! is_array($marked) || array_filter($marked, fn (mixed $id): bool => ! in_array($id, $known, true)) !== []) {
            throw InvalidResponse::foreign();
        }

        return ['marked' => array_values(array_unique($marked))];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        $hits = count(array_intersect($response['marked'], $secret['marked']));

        return max(0, ($hits - (count($response['marked']) - $hits)) / count($secret['marked']));
    }

    public function solution(array $secret): array
    {
        return ['marked' => $secret['marked']];
    }

    /**
     * Junta los trozos de texto seguidos y quita los vacíos: un corte en medio de una frase delataría la palabra.
     *
     * @param  list<string|array{id: string, text: string}>  $tokens
     * @return list<string|array{id: string, text: string}>
     */
    private static function joined(array $tokens): array
    {
        $out = [];
        foreach ($tokens as $token) {
            $last = count($out) - 1;
            if (is_string($token) && $last >= 0 && is_string($out[$last])) {
                $out[$last] .= $token;
            } elseif ($token !== '') {
                $out[] = $token;
            }
        }

        return $out;
    }
}
