<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/**
 * Un intervalo escrito de cualquiera de estas formas: [2, 4) · 2 <= x < 4 · x > 3 · |x - 3| < 1 · (-inf, 5]
 *
 * @phpstan-type Interval array{low: float|null, high: float|null, with_low: bool, with_high: bool}
 */
final class IntervalText
{
    private const string HELP = 'Escribe un intervalo: [2, 4) o 2 <= x < 4.';

    /**
     * @param  array<string, float>  $values  las variables del docente
     * @return Interval un extremo null no tiene fin
     *
     * @throws FormulaError
     */
    public static function read(string $text, array $values = []): array
    {
        $text = (string) preg_replace('/\s+/', '', strtr($text, ['−' => '-', '–' => '-', '≤' => '<=', '≥' => '>=', '∞' => 'inf']));
        if (preg_match('/^([\[(\]])(.+)[;,](.+)([\])\[])$/', $text, $m) === 1) {
            return self::make($m[2], $m[3], $m[1] === '[', $m[4] === ']', $values);
        }
        if (preg_match('/^([^<>=]+)(<=?)[a-zA-Z](<=?)([^<>=]+)$/', $text, $m) === 1) {
            return self::make($m[1], $m[4], $m[2] === '<=', $m[3] === '<=', $values);
        }
        if (preg_match('/^([^<>=]+)(>=?)[a-zA-Z](>=?)([^<>=]+)$/', $text, $m) === 1) {
            return self::make($m[4], $m[1], $m[3] === '>=', $m[2] === '>=', $values);
        }
        if (preg_match('/^(?:\||abs\()[a-zA-Z](?:([+-])([^|<>=]+?))?(?:\||\))(<=?)([^<>=]+)$/', $text, $m) === 1) {
            $center = $m[2] === '' ? 0.0 : self::number($m[2], $values) * ($m[1] === '-' ? 1 : -1);
            $reach = self::number($m[4], $values);
            if ($reach <= 0) {
                throw new FormulaError(self::HELP);
            }

            return ['low' => $center - $reach, 'high' => $center + $reach, 'with_low' => $m[3] === '<=', 'with_high' => $m[3] === '<='];
        }
        if (preg_match('/^[a-zA-Z]([<>])(=?)([^<>=]+)$/', $text, $m) === 1) {
            return $m[1] === '<' ? self::make('-inf', $m[3], false, $m[2] !== '', $values) : self::make($m[3], 'inf', $m[2] !== '', false, $values);
        }
        throw new FormulaError(self::HELP);
    }

    /** @param Interval $interval */
    public static function show(array $interval): string
    {
        return ($interval['with_low'] ? '[' : '(').($interval['low'] === null ? '-∞' : Formula::show($interval['low'], 6)).', '
            .($interval['high'] === null ? '∞' : Formula::show($interval['high'], 6)).($interval['with_high'] ? ']' : ')');
    }

    /** ¿Este extremo no tiene fin? -1, 1 o null si es un número. */
    public static function endless(string $text): ?int
    {
        return preg_match('/^\s*([+-]?)\s*(?:inf|infinito|∞|oo)\s*$/iu', strtr($text, ['−' => '-']), $m) === 1 ? ($m[1] === '-' ? -1 : 1) : null;
    }

    /**
     * @param  array<string, float>  $values
     * @return Interval
     */
    private static function make(string $low, string $high, bool $withLow, bool $withHigh, array $values): array
    {
        [$from, $to] = [self::endless($low), self::endless($high)];
        if ($from === 1 || $to === -1) {
            throw new FormulaError(self::HELP);
        }
        $out = ['low' => $from === null ? self::number($low, $values) : null, 'high' => $to === null ? self::number($high, $values) : null,
            'with_low' => $withLow && $from === null, 'with_high' => $withHigh && $to === null];
        if ($out['low'] !== null && $out['high'] !== null && $out['low'] > $out['high']) {
            throw new FormulaError('El primer número del intervalo va antes que el segundo.');
        }

        return $out;
    }

    /** @param array<string, float> $values */
    private static function number(string $text, array $values): float
    {
        return Formula::parse($text, array_map(strval(...), array_keys($values)))->value($values) ?? throw new FormulaError(self::HELP);
    }
}
