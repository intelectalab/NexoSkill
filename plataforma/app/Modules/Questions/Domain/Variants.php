<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/**
 * La misma pregunta con otros números. El docente declara las letras y entre qué valores van; al guardar se
 * eligen hasta 50 combinaciones que se pueden resolver, y quedan escritas con la pregunta. La semilla del
 * intento elige una: siempre la misma, sin volver a calcular nada.
 *
 * En los textos, {a} se cambia por su valor y {a*b} por el resultado. Entre comillas invertidas va una fórmula.
 *
 * @phpstan-type Values array<string, float>
 */
final class Variants
{
    public const int MAX = 50;

    private const int MAX_TRIES = 3000;

    /**
     * @param  list<array{name: string, from: float, to: float, step: float, values?: non-empty-list<float>}>  $variables  con «values», toma uno de esos
     * @param  string  $rules  separadas por punto y coma: «b > a; a != 0»
     * @return list<Values> una sola, vacía, si no hay variables
     *
     * @throws FormulaError
     */
    public static function combine(array $variables, string $rules, Ids $ids, int $max = self::MAX): array
    {
        if ($variables === []) {
            return [[]];
        }
        $rules = self::rules($rules, array_column($variables, 'name'));
        $counts = array_map(fn (array $v): int => isset($v['values']) ? count($v['values']) : 1 + (int) floor(($v['to'] - $v['from']) / $v['step'] + 1e-9), $variables);
        $total = (int) min(array_product($counts), PHP_INT_MAX);
        $random = $ids->random();
        // Si son pocas se prueban todas, en desorden; si son muchas, al azar
        $order = $total <= self::MAX_TRIES ? $random->shuffleArray(range(0, $total - 1)) : null;

        $rows = [];
        for ($try = 0; $try < min($total, self::MAX_TRIES) && count($rows) < $max; $try++) {
            $left = $order[$try] ?? 0;
            $row = [];
            foreach ($variables as $i => $v) {
                $step = $order === null ? $random->getInt(0, $counts[$i] - 1) : $left % $counts[$i];
                $left = intdiv($left, $counts[$i]);
                $row[$v['name']] = $v['values'][$step] ?? round($v['from'] + $step * $v['step'], 10);
            }
            if (array_all($rules, fn (\Closure $rule): bool => $rule($row))) {
                $rows[json_encode($row, JSON_THROW_ON_ERROR)] = $row;
            }
        }

        return array_values($rows);
    }

    /**
     * Deja la pregunta con los números que le tocan a esta semilla.
     *
     * @param  array{kind: string, prompt: array<string, mixed>, secret: array<string, mixed>, feedback: array<string, string>, hint: string, explanation: string}  $version
     * @return array{kind: string, prompt: array<string, mixed>, secret: array<string, mixed>, feedback: array<string, string>, hint: string, explanation: string}
     */
    public static function pick(array $version, int $seed): array
    {
        $variants = $version['secret']['variants'] ?? null;
        if (! is_array($variants)) {
            return $version;
        }
        $row = $variants[$seed % count($variants)];
        unset($version['secret']['variants']);
        $version['secret'] = [...$version['secret'], ...$row];
        if ($row['values'] === []) {
            return $version;
        }
        $fill = fn (string $text): string => self::fill($text, $row['values']);

        return [...$version,
            'prompt' => array_map(fn (mixed $v): mixed => self::fillAll($v, $row['values']), $version['prompt']),
            'feedback' => array_map($fill, $version['feedback']), 'hint' => $fill($version['hint']), 'explanation' => $fill($version['explanation'])];
    }

    /** @param Values $values */
    public static function fill(string $text, array $values): string
    {
        $names = array_keys($values);
        $number = function (string $inside) use ($values, $names): string {
            $value = Formula::parse($inside, $names)->value($values) ?? 0.0;

            return fmod($value, 1) == 0.0 ? Formula::show($value, 15) : Formula::show($value, max(6, 3 + (int) floor(log10(abs($value)))));
        };

        return FormulaText::map($text, fn (string $plain): string => self::fillPlain($plain, $values, $number), $number);
    }

    /**
     * @param  Values  $values
     * @param  \Closure(string): string  $number
     */
    private static function fillPlain(string $text, array $values, \Closure $number): string
    {
        $put = fn (string $text, bool $tidy): string => (string) preg_replace_callback('/\{([^{}]+)\}/', fn (array $m): string => $number($m[1]), $tidy ? self::guardSigns($text, $values) : $text);

        // Los pares están fuera de las comillas invertidas; los impares, dentro
        $parts = explode('`', $text);
        foreach ($parts as $i => $part) {
            $parts[$i] = $i % 2 === 1 ? self::tidy($put($part, true)) : $put($part, false);
        }

        return implode('`', $parts);
    }

    /**
     * Lo que está mal escrito entre llaves, si hay algo.
     *
     * @param  list<Values>  $rows
     */
    public static function problem(string $text, array $rows): ?string
    {
        $names = array_keys($rows[0] ?? []);
        $wanted = [];
        // Dentro de una fórmula visual las llaves son de LaTeX: solo cuenta lo que va en \var{…}
        FormulaText::map($text, function (string $plain) use (&$wanted): string {
            preg_match_all('/\{([^{}]*)\}/', $plain, $found);
            $wanted = [...$wanted, ...$found[1]];

            return '';
        }, function (string $inside) use (&$wanted): string {
            $wanted[] = $inside;

            return '';
        });
        foreach ($names === [] ? [] : $wanted as $inside) {
            try {
                $formula = Formula::parse($inside, $names);
            } catch (FormulaError $e) {
                return "Entre llaves, en {{$inside}}: {$e->getMessage()} Tus variables son: ".implode(', ', $names).'.';
            }
            if (array_any($rows, fn (array $row): bool => $formula->value($row) === null)) {
                return "{{$inside}} no se puede calcular con algunos valores. Cámbialos o agrega una condición.";
            }
        }

        return null;
    }

    /** @param Values $values */
    private static function fillAll(mixed $value, array $values): mixed
    {
        return match (true) {
            is_string($value) => self::fill($value, $values),
            is_array($value) => array_map(fn (mixed $v): mixed => self::fillAll($v, $values), $value),
            default => $value,
        };
    }

    /**
     * Un negativo elevado o multiplicado lleva paréntesis: con a = -3, «{a}^2» es (-3)^2.
     *
     * @param  Values  $values
     */
    private static function guardSigns(string $text, array $values): string
    {
        return (string) preg_replace_callback('~(?<before>[*/·×^]\s*)?\{(?<in>[^{}]+)\}(?=(?<after>\s*\^)?)~u', function (array $m) use ($values): string {
            $negative = (Formula::parse($m['in'], array_keys($values))->value($values) ?? 0.0) < 0;
            $inside = '{'.$m['in'].'}';

            return $m['before'].($negative && ($m['before'] !== '' || ($m['after'] ?? '') !== '') ? "($inside)" : $inside);
        }, $text);
    }

    /** «2x + -3» se escribe «2x - 3», y «1x», «x». */
    private static function tidy(string $formula): string
    {
        $formula = (string) preg_replace(['/\+\s*-/', '/-\s*-/'], ['- ', '+ '], $formula);

        return (string) preg_replace('/(?<![\w.,^])1(?=[a-zA-Z](?![a-zA-Z]))/', '', $formula);
    }

    /**
     * Condiciones separadas por punto y coma. Se cumplen si todas dan verdadero.
     *
     * @param  list<string>  $names
     * @return list<\Closure(Values): bool>
     *
     * @throws FormulaError
     */
    public static function rules(string $text, array $names): array
    {
        $out = [];
        foreach (array_filter(array_map(trim(...), explode(';', $text)), fn (string $r): bool => $r !== '') as $rule) {
            if (preg_match('/^([^<>=!≠≤≥]+)(<=|>=|!=|<|>|=|≠|≤|≥)([^<>=!≠≤≥]+)$/u', $rule, $m) !== 1) {
                throw new FormulaError("No entendemos «{$rule}». Escribe condiciones como b > a o a != 0.");
            }
            [$left, $right] = [Formula::parse($m[1], $names), Formula::parse($m[3], $names)];
            $out[] = function (array $values) use ($left, $right, $m): bool {
                [$a, $b] = [$left->value($values), $right->value($values)];
                if ($a === null || $b === null) {
                    return false;
                }
                $same = abs($a - $b) < 1e-9 * max(1, abs($a));

                return match ($m[2]) {
                    '<' => $a < $b && ! $same, '>' => $a > $b && ! $same,
                    '<=', '≤' => $a < $b || $same, '>=', '≥' => $a > $b || $same,
                    '!=', '≠' => ! $same, default => $same,
                };
            };
        }

        return $out;
    }
}
