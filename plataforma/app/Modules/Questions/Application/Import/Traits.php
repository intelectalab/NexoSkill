<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Modules\Questions\Domain\FormulaText;
use App\Modules\Questions\Domain\OptionOrder;

/**
 * Lo que conviene mirar de una pregunta antes de guardarla. Son sugerencias: no cambian nada solas ni impiden guardar.
 *
 * @phpstan-import-type Data from Found
 */
final class Traits
{
    /**
     * @param  Data  $data
     * @return list<string> LONGEST, NO_CASE, LAST, NEGATIVE o NO_OPENING
     */
    public static function of(array $data): array
    {
        $options = in_array($data['kind'], ['single', 'multi'], true) ? $data['content']['options'] : [];
        $text = $data['kind'] === 'tf' ? $data['content']['statements'][0]['text'] : $data['stem'];
        $text = FormulaText::outside($text, fn (string $t): string => $t);

        return array_keys(array_filter([
            'LONGEST' => $data['kind'] === 'single' && self::longest($options),
            'NO_CASE' => trim($data['case'] ?? '') === '' && preg_match('/\b(?:est[ea]|dich[oa]|el|del|al) (?:caso|servicio)(?: (?:anterior|descrito|planteado|presentado))?\b/iu', $text, $m) === 1 && preg_match('/^(?:el|del|al) servicio$/iu', $m[0]) !== 1,
            'LAST' => array_any($options, fn (array $o): bool => OptionOrder::goesLast($o['text'])),
            'NEGATIVE' => $options !== [] && self::negative($text),
            'NO_OPENING' => str_contains($text, '?') && ! str_contains($text, '¿'),
        ]));
    }

    /** Agrega el «¿» al empezar la última oración que pregunta. */
    public static function opened(string $text): string
    {
        return str_contains($text, '¿') ? $text : (string) preg_replace('/((?:^|[.:;!)\n]\s+))((?![\s.:;!?])(?:(?![.:;!]\s|\n)[^?])*\?[^?]*)$/u', '$1¿$2', $text, 1);
    }

    /** @param list<array{text: string, correct: bool}> $options */
    private static function longest(array $options): bool
    {
        $size = fn (bool $correct): int => max([0, ...array_map(fn (array $o): int => mb_strlen($o['text']), array_filter($options, fn (array $o): bool => $o['correct'] === $correct))]);

        return $size(true) > $size(false);
    }

    /** «no» o «excepto» en lo que se pide, sin destacar. */
    private static function negative(string $text): bool
    {
        $text = (string) preg_replace('/\*\*.+?\*\*/s', '', $text);
        // Lo que se pide es la última oración
        $parts = preg_split('/(?<=[.;:])\s+|¿/u', trim($text)) ?: [];

        return preg_match('/\b(?:no|excepto|salvo)\b/iu', (string) end($parts)) === 1;
    }
}
