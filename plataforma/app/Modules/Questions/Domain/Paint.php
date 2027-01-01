<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

use Closure;

/**
 * Los valores de un estilo de preguntas, y si se lee cada uno. Es la misma cuenta que hace la pantalla al elegir un
 * color (frontend/src/questions/styles.ts): aquí se repite porque lo que llega no es de fiar.
 *
 * @phpstan-type Values array{background: string, background2: string|null, card: string|null, options: list<string>, option_ink: string, accent: string, ink: string, radius: int, weight: int}
 */
final readonly class Paint
{
    /** Para que un texto se lea (WCAG 2.2), y lo que pide el estilo para baja visión. */
    private const float READABLE = 4.5;

    private const float STRONG = 7.0;

    /**
     * @param  Values  $paint
     * @return array<string, string> el color que no se lee => el tono más cercano que sí; vacío si no hay ninguno
     */
    public static function unread(array $paint, string $base): array
    {
        $ratio = $base === 'CONTRAST' ? self::STRONG : self::READABLE;
        ['background' => $from, 'background2' => $to, 'card' => $card, 'option_ink' => $optionInk, 'accent' => $accent, 'ink' => $ink] = $paint;
        $reads = fn (string $text, ?string $a, ?string $b = null): bool => array_all(self::grounds((string) $a, $b), fn (string $ground): bool => self::contrast($text, $ground) >= $ratio);
        $found = [];
        if (! $reads($ink, $from, $to)) {
            // Con dos colores se culpa al que falla solo; si es la mezcla, al segundo
            $second = $to !== null && $reads($ink, $from);
            $found[$second ? 'background2' : 'background'] = $second ? self::nearest($to, fn (string $c): bool => $reads($ink, $from, $c)) : self::nearest($from, fn (string $c): bool => $reads($ink, $c));
        }
        if (! $reads($accent, $from, $to)) {
            $found['accent'] = self::nearest($accent, fn (string $c): bool => $reads($c, $from, $to));
        }
        if ($card !== null && ! $reads($optionInk, $card)) {
            $found['card'] = self::nearest($card, fn (string $c): bool => $reads($optionInk, $c));
        }
        foreach ($paint['options'] as $i => $option) {
            if (! $reads($card ?? $optionInk, $option)) {
                $found["options.$i"] = self::nearest($option, fn (string $c): bool => $reads($card ?? $optionInk, $c));
            }
        }

        return $found;
    }

    public static function contrast(string $a, string $b): float
    {
        $lights = [self::luminance($a), self::luminance($b)];

        return (max($lights) + 0.05) / (min($lights) + 0.05);
    }

    /** @return list<string> los tonos por los que pasa el fondo */
    private static function grounds(string $from, ?string $to): array
    {
        return $to === null ? [$from] : array_map(fn (float $at): string => self::mix($from, $to, $at), [0.0, 0.25, 0.5, 0.75, 1.0]);
    }

    /** @param Closure(string): bool $passes */
    private static function nearest(string $color, Closure $passes): string
    {
        for ($step = 1; $step <= 100; $step++) {
            foreach (['#000000', '#ffffff'] as $toward) {
                $candidate = self::mix($color, $toward, $step / 100);
                if ($passes($candidate)) {
                    return $candidate;
                }
            }
        }

        return '';
    }

    private static function mix(string $color, string $toward, float $amount): string
    {
        [$a, $b] = [self::parse($color), self::parse($toward)];

        return '#'.implode('', array_map(fn (int $x, int $y): string => sprintf('%02x', (int) round($x + ($y - $x) * $amount)), $a, $b));
    }

    private static function luminance(string $color): float
    {
        [$r, $g, $b] = array_map(fn (int $c): float => $c / 255 <= 0.04045 ? $c / 255 / 12.92 : (($c / 255 + 0.055) / 1.055) ** 2.4, self::parse($color));

        return 0.2126 * $r + 0.7152 * $g + 0.0722 * $b;
    }

    /** @return list<int> */
    private static function parse(string $color): array
    {
        return array_map(fn (string $part): int => (int) hexdec($part), str_split(substr($color, 1), 2));
    }
}
