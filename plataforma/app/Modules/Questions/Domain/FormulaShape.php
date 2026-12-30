<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/**
 * Cómo está escrita una fórmula, no cuánto vale: 2/4 y 1/2 son iguales y tienen formas distintas.
 *
 * No cuentan los espacios, el «·», los paréntesis que no cambian nada, un 1 que multiplica ni el orden de lo que se suma o
 * se multiplica: (x+1)(x-1) es la misma forma que (x-1)*(x+1). Todo lo demás cuenta: x*x no es x^2, ni 0.5 es 1/2.
 *
 * Lo que sale solo de las variables del docente se calcula: con a = 3, «x + 2*a» tiene la forma de x + 6, y con a = 2 y
 * b = 4, «a/b» la de 1/2.
 *
 * @phpstan-type Factor array<array-key, mixed>
 * @phpstan-type Term array{int, list<Factor>, list<Factor>}
 */
final class FormulaShape
{
    /** @var list<Term> lo que se suma: [signo, lo que multiplica, lo que divide] */
    private readonly array $terms;

    /** @var array<string, float> */
    private readonly array $values;

    /** @param array<string, float> $values */
    private function __construct(Formula $formula, array $values)
    {
        // De la base vuelven sin decimales los que no los tienen
        $this->values = array_map(floatval(...), $values);
        $this->terms = $this->sum($formula->tree());
    }

    /**
     * @param  list<string>  $letters
     * @param  array<string, float>  $values  las variables del docente, con los números que le tocaron a esta persona
     *
     * @throws FormulaError
     */
    public static function of(string $text, array $letters, array $values = [], bool $imaginary = false): self
    {
        return new self(Formula::parse($text, [...$letters, ...array_keys($values)], $imaginary), $values);
    }

    public function isLike(self $other): bool
    {
        return self::key($this->terms) === self::key($other->terms);
    }

    /** Escrita otra vez, ya con sus números. */
    public function text(): string
    {
        return self::write($this->terms);
    }

    /**
     * @param  array<array-key, mixed>  $tree
     * @return list<Term>
     */
    private function sum(array $tree): array
    {
        if ($tree[0] !== '+' && $tree[0] !== '-') {
            return [$this->product($tree)];
        }
        $right = $this->sum($tree[2]);
        if ($tree[0] === '-') {
            // Quitar un paréntesis después de un menos sí cambia lo escrito: a - (b + c)
            $right = count($right) === 1 ? [[-$right[0][0], $right[0][1], $right[0][2]]] : [[-1, [['sum', $right]], []]];
        }
        // «-x» se lee como 0 - x
        $left = $tree[0] === '-' && $tree[1] === ['num', 0.0] ? [] : $this->sum($tree[1]);

        return self::added([...$left, ...$right]);
    }

    /**
     * @param  array<array-key, mixed>  $tree
     * @return Term
     */
    private function product(array $tree): array
    {
        if ($tree[0] === '*' || $tree[0] === '/') {
            [$left, $right] = [$this->single($tree[1]), $this->single($tree[2])];
            if ($tree[0] === '*') {
                return self::folded([$left[0] * $right[0], [...$left[1], ...$right[1]], [...$left[2], ...$right[2]]]);
            }
            // Una fracción debajo de otra se queda como está: a/(b/c)
            $below = $right[2] === [] ? $right[1] : [['sum', [[1, $right[1], $right[2]]]]];

            return self::folded([$left[0] * $right[0], $left[1], [...$left[2], ...$below]]);
        }
        if ($tree[0] === 'num') {
            return [1, [['num', $tree[1], false]], []];
        }
        if ($tree[0] === 'i') {
            return [1, [['name', 'i']], []];
        }
        if ($tree[0] === 'name') {
            $value = $this->values[$tree[1]] ?? null;

            return $value === null ? [1, [['name', $tree[1]]], []] : [$value < 0 ? -1 : 1, [['num', abs($value), true]], []];
        }
        if ($tree[0] === '^') {
            return $this->power($tree);
        }
        if ($tree[0] === 'fn' && $tree[1] !== 'exp') {
            $inside = array_values(array_map($this->sum(...), array_slice($tree, 2)));

            return $this->known($tree[1], $inside) ?? [1, [['fn', $tree[1], ...$inside]], []];
        }
        if ($tree[0] === 'fn') {
            // exp(x) es otra manera de escribir e^x
            return [1, [['^', ['num', M_E, false], $this->sum($tree[2])]], []];
        }
        $inside = $this->sum($tree);

        return count($inside) === 1 ? $inside[0] : [1, [['sum', $inside]], []];
    }

    /**
     * Lo que multiplica o divide. Una suma entra entera, entre paréntesis.
     *
     * @param  array<array-key, mixed>  $tree
     * @return Term
     */
    private function single(array $tree): array
    {
        $inside = $this->sum($tree);

        return count($inside) === 1 ? $inside[0] : [1, [['sum', $inside]], []];
    }

    /**
     * @param  array<array-key, mixed>  $tree
     * @return Term
     */
    private function power(array $tree): array
    {
        [$base, $by] = [$this->single($tree[1]), $this->sum($tree[2])];
        [$under, $over] = [self::number($base), count($by) === 1 ? self::number($by[0]) : null];
        if ($over !== null && $over[2] && $over[0] === 1.0 * $over[1]) {
            return $base;
        }
        if ($under !== null && $over !== null && ($under[2] || $over[2])) {
            $value = ($under[0] / $under[1]) ** ($over[0] / $over[1]);
            if (is_finite($value) && floor($value) === $value) {
                return [$value < 0 ? -1 : 1, [['num', abs($value), true]], []];
            }
        }
        $isPlain = $base[0] === 1 && count($base[1]) === 1 && $base[2] === [];

        return [1, [['^', $isPlain ? $base[1][0] : ['sum', [$base]], $by]], []];
    }

    /**
     * Con a = 16, «sqrt(a)» es 4; con a = 5 se queda como raíz.
     *
     * @param  list<list<Term>>  $inside
     * @return Term|null
     */
    private function known(string $name, array $inside): ?array
    {
        $numbers = array_map(fn (array $terms): ?array => count($terms) === 1 ? self::number($terms[0]) : null, $inside);
        if (in_array(null, $numbers, true) || ! array_any($numbers, fn (array $n): bool => $n[2])) {
            return null;
        }
        $value = Formula::parse("$name(".implode(', ', array_map(self::write(...), $inside)).')', [])->value([]);

        return $value === null || floor($value) !== $value ? null : [$value < 0 ? -1 : 1, [['num', abs($value), true]], []];
    }

    /**
     * Junta los números cuando alguno sale de las variables, y simplifica la fracción que quede.
     *
     * @param  Term  $term
     * @return Term
     */
    private static function folded(array $term): array
    {
        [$sign, $up, $down] = $term;
        $isNumber = fn (array $f): bool => $f[0] === 'num' && $f[1] !== M_PI && $f[1] !== M_E;
        $known = array_filter([...$up, ...$down], fn (array $f): bool => $f[0] === 'num' && $f[2]);
        if ($known !== []) {
            [$p, $q] = [1.0, 1.0];
            foreach (array_filter($up, $isNumber) as $f) {
                $p *= $f[1];
            }
            foreach (array_filter($down, $isNumber) as $f) {
                $q *= $f[1];
            }
            if ($p == 0.0 && $q != 0.0) {
                return [1, [['num', 0.0, true]], []];
            }
            [$p, $q] = self::reduced($p, $q);
            $up = [['num', $p, true], ...array_filter($up, fn (array $f): bool => ! $isNumber($f))];
            $down = [...($q === 1.0 ? [] : [['num', $q, true]]), ...array_filter($down, fn (array $f): bool => ! $isNumber($f))];
        }
        $rest = array_values(array_filter($up, fn (array $f): bool => $f[0] !== 'num' || $f[1] !== 1.0));

        return [$sign, $rest === [] ? [['num', 1.0, $known !== []]] : $rest, $down];
    }

    /**
     * Suma los términos que son solo números, si alguno sale de las variables.
     *
     * @param  list<Term>  $terms
     * @return list<Term>
     */
    private static function added(array $terms): array
    {
        $numbers = array_map(self::number(...), $terms);
        if (! array_any($numbers, fn (?array $n): bool => $n !== null && $n[2])) {
            return $terms;
        }
        [$p, $q, $at] = [0.0, 1.0, null];
        $out = [];
        foreach ($terms as $i => $term) {
            if ($numbers[$i] === null) {
                $out[] = $term;

                continue;
            }
            $at ??= count($out);
            [$p, $q] = [$p * $numbers[$i][1] + $numbers[$i][0] * $q, $q * $numbers[$i][1]];
        }
        if (abs($p) < 1e-12) {
            return $out === [] ? [[1, [['num', 0.0, true]], []]] : $out;
        }
        [$size, $q] = self::reduced(abs($p), $q);
        array_splice($out, $at ?? 0, 0, [[$p < 0 ? -1 : 1, [['num', $size, true]], $q === 1.0 ? [] : [['num', $q, true]]]]);

        return $out;
    }

    /**
     * Un término que es solo un número: numerador con su signo, denominador y si sale de las variables.
     *
     * @param  Term  $term
     * @return array{float, float, bool}|null
     */
    private static function number(array $term): ?array
    {
        [$sign, $up, $down] = $term;
        if (count($up) !== 1 || count($down) > 1 || array_any([...$up, ...$down], fn (array $f): bool => $f[0] !== 'num' || $f[1] === M_PI || $f[1] === M_E)) {
            return null;
        }

        return [$sign * $up[0][1], $down[0][1] ?? 1.0, $up[0][2] || ($down[0][2] ?? false)];
    }

    /** @return array{float, float} */
    private static function reduced(float $p, float $q): array
    {
        if ($q == 0.0 || floor($p) !== $p || floor($q) !== $q || max($p, $q) > 1e15) {
            // Con decimales no hay fracción que simplificar
            return $q == 0.0 ? [$p, $q] : [round($p / $q, 12), 1.0];
        }
        [$a, $b] = [$p, $q];
        while ($b > 0) {
            [$a, $b] = [$b, fmod($a, $b)];
        }

        return [$p / $a, $q / $a];
    }

    /** @param list<Term> $terms */
    private static function key(array $terms): string
    {
        $all = array_map(function (array $term): string {
            $sorted = function (array $factors): string {
                $keys = array_map(self::factorKey(...), $factors);
                sort($keys);

                return implode('*', $keys);
            };

            return ($term[0] < 0 ? '-' : '+').$sorted($term[1]).($term[2] === [] ? '' : '/'.$sorted($term[2]));
        }, $terms);
        sort($all);

        return '('.implode('', $all).')';
    }

    /** @param Factor $factor */
    private static function factorKey(array $factor): string
    {
        return match ($factor[0]) {
            'num' => sprintf('%.12g', $factor[1]),
            'name' => $factor[1],
            'sum' => self::key($factor[1]),
            '^' => '['.self::factorKey($factor[1]).'^'.self::key($factor[2]).']',
            default => $factor[1].'{'.implode(',', array_map(self::key(...), array_slice($factor, 2))).'}',
        };
    }

    /** @param list<Term> $terms */
    private static function write(array $terms): string
    {
        $out = '';
        foreach ($terms as $i => [$sign, $up, $down]) {
            $out .= $i === 0 ? ($sign < 0 ? '-' : '') : ($sign < 0 ? ' - ' : ' + ');
            $out .= implode('*', array_map(self::factorText(...), $up));
            $below = implode('*', array_map(self::factorText(...), $down));
            $out .= $down === [] ? '' : '/'.(count($down) > 1 ? "($below)" : $below);
        }

        return $out;
    }

    /** @param Factor $factor */
    private static function factorText(array $factor): string
    {
        if ($factor[0] === '^') {
            $by = self::write($factor[2]);
            $base = self::factorText($factor[1]);

            return ($factor[1][0] === '^' ? "($base)" : $base).'^'.(preg_match('/^[\w.]+$/', $by) === 1 ? $by : "($by)");
        }

        return match ($factor[0]) {
            'num' => match ($factor[1]) {
                M_PI => 'pi', M_E => 'e', default => Formula::show($factor[1], 12)
            },
            'name' => $factor[1],
            'sum' => '('.self::write($factor[1]).')',
            default => $factor[1].'('.implode(', ', array_map(self::write(...), array_slice($factor, 2))).')',
        };
    }
}
