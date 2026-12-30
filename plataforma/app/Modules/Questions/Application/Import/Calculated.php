<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Modules\Questions\Domain\Formula;
use App\Modules\Questions\Domain\FormulaError;

/** Una calculada de Moodle: sus variables, y su fórmula escrita como aquí. */
final readonly class Calculated
{
    private const array FUNCTIONS = ['sqrt' => 'sqrt', 'abs' => 'abs', 'exp' => 'exp', 'log' => 'ln', 'log10' => 'log', 'sin' => 'sin', 'cos' => 'cos', 'tan' => 'tan', 'asin' => 'asin', 'acos' => 'acos', 'atan' => 'atan',
        'sinh' => 'sinh', 'cosh' => 'cosh', 'tanh' => 'tanh', 'asinh' => 'asinh', 'acosh' => 'acosh', 'atanh' => 'atanh', 'floor' => 'floor', 'ceil' => 'ceil', 'fact' => 'factorial'];

    /**
     * @param  array<string, string>  $names  cómo se llamaba cada una en Moodle y cómo se llama aquí
     * @param  list<array{name: string, from: float, to: float, step: float}>  $variables
     */
    private function __construct(private array $names, public array $variables) {}

    /** @param list<array{name: string, min: string, max: string, decimals: int, values: list<float>}> $sets */
    public static function of(array $sets): self
    {
        if ($sets === []) {
            throw new NotConverted('Es una calculada y no trae los valores de sus variables. Expórtala de nuevo desde Moodle.');
        }
        if (count($sets) > 6) {
            throw new NotConverted('Usa más de 6 variables.');
        }
        $good = fn (string $name): bool => preg_match('/^(?!e$|C$|r\d$)[A-Za-z]\d?$/', $name) === 1;
        $taken = array_values(array_filter(array_column($sets, 'name'), $good));
        $names = $variables = [];
        foreach ($sets as $set) {
            $name = $set['name'];
            if (! $good($name)) {
                foreach (str_split('abcdfghijklmnopqrstuvwxyzABDEFGHIJKLMNOPQRSTUVWXYZ') as $letter) {
                    if (! in_array($letter, $taken, true)) {
                        $taken[] = $name = $letter;
                        break;
                    }
                }
            }
            $names[$set['name']] = $name;
            $variables[] = ['name' => $name, ...self::range($set)];
        }

        return new self($names, $variables);
    }

    /**
     * @param  array{name: string, min: string, max: string, decimals: int, values: list<float>}  $set
     * @return array{from: float, to: float, step: float}
     */
    private static function range(array $set): array
    {
        $values = array_values(array_unique($set['values'], SORT_NUMERIC));
        sort($values);
        $step = count($values) > 1 ? round($values[1] - $values[0], 6) : 0.0;
        for ($i = 2; $i < count($values); $i++) {
            if (abs($values[$i] - $values[$i - 1] - $step) > 1e-6) {
                $step = 0.0;
            }
        }
        if ($step > 0) {
            return ['from' => $values[0], 'to' => $values[count($values) - 1], 'step' => $step];
        }
        if (! is_numeric($set['min']) || ! is_numeric($set['max'])) {
            throw new NotConverted("No dice entre qué valores va «{$set['name']}».");
        }

        return ['from' => (float) $set['min'], 'to' => (float) $set['max'], 'step' => max(0.0001, 10 ** -$set['decimals'])];
    }

    /** «{P}*pow({L},2)» → «P*(L)^(2)» */
    public function formula(string $text): string
    {
        $text = (string) preg_replace_callback('/\{([^{}]+)\}/', fn (array $m): string => $this->names[trim($m[1])] ?? throw new NotConverted("Usa «{$m[1]}», y no dice entre qué valores va."), trim($text));
        $text = (string) preg_replace_callback('/(\d+(?:\.\d+)?)[eE]([-+]?\d+)/', fn (array $m): string => "($m[1]*10^($m[2]))", $text);
        $text = str_replace('**', '^', (string) preg_replace('/\bpi\s*\(\s*\)/i', 'pi', $text));
        $text = self::powers($text);
        $text = (string) preg_replace_callback('/\b([A-Za-z]\w*)\s*\(/', fn (array $m): string => in_array($m[1], $this->names, true) || $m[1] === 'pi' ? "$m[1]*(" : (self::FUNCTIONS[strtolower($m[1])] ?? throw new NotConverted("Usa la función «{$m[1]}», que aquí no existe.")).'(', $text);
        try {
            Formula::parse($text, array_values($this->names));
        } catch (FormulaError $e) {
            throw new NotConverted('No se pudo leer su fórmula: '.$e->getMessage());
        }

        return $text;
    }

    /** En los textos, {P} es la variable; dentro de una fórmula visual va como \var{P}. */
    public function text(string $html): string
    {
        $html = (string) preg_replace_callback('/\{=((?:[^{}]|\{[^{}]*\})+)\}/', fn (array $m): string => "\3".$this->formula(html_entity_decode($m[1]))."\4", $html);
        $put = fn (string $open, string $close): \Closure => fn (string $t): string => strtr((string) preg_replace_callback('/\{([^{}\\\\]+)\}/', fn (array $m): string => isset($this->names[$m[1]]) ? $open.$this->names[$m[1]].$close : $m[0], $t), ["\3" => $open, "\4" => $close]);
        $out = '';
        foreach (preg_split('/(\\\\\(.+?\\\\\)|\\\\\[.+?\\\\\]|\$\$.+?\$\$)/s', $html, flags: PREG_SPLIT_DELIM_CAPTURE) ?: [] as $i => $part) {
            $out .= ($i % 2 === 0 ? $put('{', '}') : $put('\\var{', '}'))($part);
        }

        return $out;
    }

    /** pow(a, b) → (a)^(b), también una dentro de otra. */
    private static function powers(string $text): string
    {
        while (preg_match('/\bpow\s*\(/i', $text, $m, PREG_OFFSET_CAPTURE) === 1) {
            [$start, $from] = [$m[0][1], $m[0][1] + strlen($m[0][0])];
            [$depth, $comma, $end] = [0, null, null];
            for ($i = $from; $i < strlen($text); $i++) {
                if ($text[$i] === '(') {
                    $depth++;
                } elseif ($text[$i] === ',' && $depth === 0) {
                    $comma = $i;
                } elseif ($text[$i] === ')' && $depth-- === 0) {
                    $end = $i;
                    break;
                }
            }
            if ($comma === null || $end === null) {
                throw new NotConverted('No se pudo leer su fórmula: «pow» está incompleta.');
            }
            $text = substr($text, 0, $start).'(('.trim(substr($text, $from, $comma - $from)).')^('.trim(substr($text, $comma + 1, $end - $comma - 1)).'))'.substr($text, $end + 1);
        }

        return $text;
    }
}
