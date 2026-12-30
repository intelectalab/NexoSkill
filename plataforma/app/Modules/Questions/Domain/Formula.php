<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/**
 * Una fórmula escrita como texto: 2x^2 + 3(a+1) · sqrt(b)/2 · sen(pi/6)
 *
 * Solo calcula números, con la misma gramática cerrada del servicio de matemática (evaluator.py). Nunca usa
 * eval(). Comparar dos fórmulas con letras es trabajo de ese servicio.
 */
final class Formula
{
    private const int MAX_LENGTH = 200;

    private const int MAX_DEPTH = 30;

    private const array FUNCTIONS = ['sin', 'sen', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln', 'log', 'exp', 'sqrt', 'abs'];

    /** Estas solo cuentan si las sigue un paréntesis: «mod» suelto sigue siendo m·o·d. */
    private const array CALLED = ['asinh', 'acosh', 'atanh', 'sinh', 'senh', 'cosh', 'tanh', 'floor', 'ceil', 'factorial', ...self::PAIRED];

    /** Llevan dos datos, separados por una coma: mod(7, 3) */
    private const array PAIRED = ['mod', 'comb'];

    private const array CONSTANTS = ['pi', 'e'];

    /** La unidad imaginaria, solo si la pregunta es «Con números complejos». La «j» de los ingenieros vale lo mismo. */
    public const array IMAGINARY = ['i', 'j'];

    private const array SYMBOLS = ['²' => '^2', '³' => '^3', '·' => '*', '×' => '*', '÷' => '/', '−' => '-', 'π' => 'pi', '√' => 'sqrt', '**' => '^'];

    /** @var list<string> */
    private array $tokens;

    private int $at = 0;

    private int $depth = 0;

    /** @var array<string, true> */
    private array $used = [];

    /** @var array<array-key, mixed> el árbol: ['+', a, b], ['num', 3.0], ['i'], ['name', 'a'], ['fn', 'sin', a], ['fn', 'mod', a, b] */
    private readonly array $tree;

    /**
     * @param  list<string>|null  $names  las letras que se admiten. Null: cualquier letra suelta
     *
     * @throws FormulaError
     */
    private function __construct(string $text, private readonly ?array $names, private readonly bool $imaginary)
    {
        $this->tokens = $this->tokenize($text);
        $this->tree = $this->sum();
        if ($this->at < count($this->tokens)) {
            throw new FormulaError("Sobra «{$this->tokens[$this->at]}».");
        }
    }

    /** @param list<string>|null $names */
    public static function parse(string $text, ?array $names = null, bool $imaginary = false): self
    {
        return new self($text, $names, $imaginary);
    }

    /** @return array<array-key, mixed> cómo está escrita, para comparar la forma */
    public function tree(): array
    {
        return $this->tree;
    }

    /** @return list<string> las letras que usa */
    public function letters(): array
    {
        return array_keys($this->used);
    }

    /**
     * @param  array<string, float>  $values
     * @return float|null null si no está definida, como 1/0
     */
    public function value(array $values): ?float
    {
        $value = self::evaluate($this->tree, $values);

        return is_finite($value) ? $value : null;
    }

    /**
     * Lo mismo sobre los números complejos.
     *
     * @param  array<string, float>  $values
     * @return array{float, float}|null parte real e imaginaria; null si no está definida, como ln(0)
     */
    public function complex(array $values): ?array
    {
        return self::onPlane($this->tree, $values);
    }

    /** Un número sin restos de la máquina: 0.3, no 0.30000000000000004. */
    public static function show(float $value, int $digits = 10): string
    {
        if ($value == 0.0) {
            return '0';
        }
        $decimals = max(0, min(12, $digits - 1 - (int) floor(log10(abs($value)))));
        $text = number_format($value, $decimals, '.', '');
        $text = str_contains($text, '.') ? rtrim(rtrim($text, '0'), '.') : $text;

        return $text === '-0' ? '0' : $text;
    }

    /** @return list<string> */
    private function tokenize(string $text): array
    {
        $text = trim(strtr($text, self::SYMBOLS));
        if ($text === '' || mb_strlen($text) > self::MAX_LENGTH) {
            throw new FormulaError($text === '' ? 'Escribe la fórmula.' : 'La fórmula es demasiado larga.');
        }
        $tokens = [];
        // Por cada paréntesis abierto, si es de una función con dos datos: ahí la coma separa, no es decimal
        $pairs = [];
        while ($text !== '') {
            $number = end($pairs) === true ? '\d{1,15}(?:\.\d{1,15})?|,' : '\d{1,15}(?:[.,]\d{1,15})?';
            if (preg_match("~^\s*(?:$number|[A-Za-z]+\d*|[-+*/^()])~", $text, $m) !== 1) {
                throw new FormulaError('No se admite «'.mb_substr(trim($text), 0, 1).'».');
            }
            $text = ltrim(substr($text, strlen($m[0])));
            $token = trim($m[0]);
            if ($token === '(') {
                $pairs[] = in_array(end($tokens), self::PAIRED, true);
            } elseif ($token === ')') {
                array_pop($pairs);
            }
            $tokens = ctype_alpha($token[0]) ? [...$tokens, ...$this->split($token, str_starts_with($text, '('))] : [...$tokens, $token === ',' ? $token : str_replace(',', '.', $token)];
        }

        return $tokens;
    }

    /**
     * «2xsin» es 2·x·sin, y «x2» es x·2 salvo que x2 sea un nombre de la lista.
     *
     * @return list<string>
     */
    private function split(string $word, bool $isCalled): array
    {
        $known = [...self::FUNCTIONS, ...self::CONSTANTS, ...$this->imaginary ? self::IMAGINARY : [], ...$this->names ?? []];
        usort($known, fn (string $a, string $b): int => strlen($b) <=> strlen($a));
        $out = [];
        while ($word !== '') {
            $found = ($isCalled ? array_find(self::CALLED, fn (string $k): bool => $word === $k) : null)
                ?? array_find($known, fn (string $k): bool => str_starts_with($word, $k));
            if ($found === null && preg_match('/^\d+/', $word, $m) === 1) {
                $found = $m[0];
            }
            if ($found === null && $this->names === null) {
                $found = $word[0];
            }
            if ($found === null) {
                throw new FormulaError("No se admite «{$word}».");
            }
            $out[] = $found;
            $word = substr($word, strlen($found));
        }

        return $out;
    }

    private function next(): ?string
    {
        return $this->tokens[$this->at] ?? null;
    }

    private function close(): void
    {
        if ($this->next() !== ')') {
            throw new FormulaError('Falta cerrar un paréntesis.');
        }
        $this->at++;
    }

    /** @return array<array-key, mixed> */
    private function sum(): array
    {
        if (++$this->depth > self::MAX_DEPTH) {
            throw new FormulaError('Tiene demasiados paréntesis.');
        }
        $tree = $this->term();
        while (in_array($this->next(), ['+', '-'], true)) {
            $tree = [$this->tokens[$this->at++], $tree, $this->term()];
        }
        $this->depth--;

        return $tree;
    }

    /** @return array<array-key, mixed> */
    private function term(): array
    {
        $tree = $this->signed();
        while (($next = $this->next()) !== null && ! in_array($next, ['+', '-', ')', '^', ','], true)) {
            if ($next === '*' || $next === '/') {
                $this->at++;
                $tree = [$next, $tree, $this->signed()];
            } else {
                $tree = ['*', $tree, $this->power()];
            }
        }

        return $tree;
    }

    /** @return array<array-key, mixed> */
    private function signed(): array
    {
        $negative = false;
        while (in_array($this->next(), ['+', '-'], true)) {
            $negative = $this->tokens[$this->at++] === '-' ? ! $negative : $negative;
        }
        $tree = $this->power();

        return $negative ? ['-', ['num', 0.0], $tree] : $tree;
    }

    /** @return array<array-key, mixed> */
    private function power(): array
    {
        $base = $this->atom();
        if ($this->next() !== '^') {
            return $base;
        }
        $this->at++;
        if (++$this->depth > self::MAX_DEPTH) {
            throw new FormulaError('Tiene demasiados niveles.');
        }
        $tree = ['^', $base, $this->signed()];
        $this->depth--;

        return $tree;
    }

    /** @return array<array-key, mixed> */
    private function atom(): array
    {
        $token = $this->next();
        if ($token === null) {
            throw new FormulaError('La fórmula está incompleta.');
        }
        $this->at++;
        if ($token === '(') {
            $tree = $this->sum();
            $this->close();

            return $tree;
        }
        if (is_numeric($token)) {
            return ['num', (float) $token];
        }
        if (in_array($token, $this->names ?? [], true)) {
            $this->used[$token] = true;

            return ['name', $token];
        }
        if ($this->imaginary && in_array($token, self::IMAGINARY, true)) {
            return ['i'];
        }
        if (in_array($token, [...self::FUNCTIONS, ...self::CALLED], true)) {
            if ($this->next() !== '(') {
                throw new FormulaError("Después de «{$token}» va un paréntesis.");
            }
            $this->at++;
            $tree = ['fn', $token === 'senh' ? 'sinh' : ($token === 'sen' ? 'sin' : $token), $this->sum()];
            if (in_array($token, self::PAIRED, true)) {
                if ($this->next() !== ',') {
                    throw new FormulaError("«{$token}» lleva dos datos separados por una coma, como {$token}(7, 3).");
                }
                $this->at++;
                $tree[] = $this->sum();
            }
            $this->close();

            return $tree;
        }
        if (in_array($token, self::CONSTANTS, true)) {
            return ['num', $token === 'pi' ? M_PI : M_E];
        }
        if (ctype_alpha($token)) {
            $this->used[$token] = true;

            return ['name', $token];
        }
        throw new FormulaError("«{$token}» no va ahí.");
    }

    /**
     * @param  array<array-key, mixed>  $tree
     * @param  array<string, float>  $values
     */
    private static function evaluate(array $tree, array $values): float
    {
        if ($tree[0] === 'num') {
            return $tree[1];
        }
        if ($tree[0] === 'name') {
            return $values[$tree[1]] ?? NAN;
        }
        if ($tree[0] === 'i') {
            return NAN;
        }
        $a = self::evaluate($tree[0] === 'fn' ? $tree[2] : $tree[1], $values);
        if ($tree[0] === 'fn') {
            return match ($tree[1]) {
                'sin' => sin($a), 'cos' => cos($a), 'tan' => tan($a), 'asin' => asin($a), 'acos' => acos($a), 'atan' => atan($a),
                'ln' => $a > 0 ? log($a) : NAN, 'log' => $a > 0 ? log10($a) : NAN, 'exp' => exp($a), 'sqrt' => sqrt($a), 'abs' => abs($a),
                'sinh' => sinh($a), 'cosh' => cosh($a), 'tanh' => tanh($a), 'asinh' => asinh($a), 'acosh' => $a >= 1 ? acosh($a) : NAN, 'atanh' => abs($a) < 1 ? atanh($a) : NAN,
                default => self::whole($tree[1], $a, isset($tree[3]) ? self::evaluate($tree[3], $values) : 0.0),
            };
        }
        $b = self::evaluate($tree[2], $values);

        return match ($tree[0]) {
            '+' => $a + $b, '-' => $a - $b, '*' => $a * $b,
            '/' => $b == 0.0 ? NAN : $a / $b,
            default => $a == 0.0 && $b < 0 ? NAN : $a ** $b,
        };
    }

    /** Las de números enteros. El resto de la máquina no las cambia: floor(0.3/0.1) es 3. */
    private static function whole(string $name, float $a, float $b): float
    {
        if ($name === 'floor' || $name === 'ceil') {
            return $name === 'floor' ? floor($a + 1e-9) : ceil($a - 1e-9);
        }
        if ($name === 'mod') {
            return $b == 0.0 ? NAN : $a - $b * floor($a / $b + 1e-9);
        }
        [$n, $k] = [round($a), $name === 'comb' ? round($b) : 0.0];
        $isWhole = abs($a - $n) < 1e-9 && $n >= 0 && ($name === 'factorial' || (abs($b - $k) < 1e-9 && $k >= 0));
        // Más allá no cabe en un número de la máquina
        if (! $isWhole || $n > ($name === 'factorial' ? 170 : 1000)) {
            return NAN;
        }
        if ($name === 'factorial') {
            return $n < 2 ? 1.0 : (float) array_product(range(1.0, $n));
        }
        $out = $k > $n ? 0.0 : 1.0;
        for ($i = 1.0; $i <= min($k, $n - $k); $i++) {
            $out = round($out * ($n - $i + 1) / $i);
        }

        return $out;
    }

    /**
     * @param  array<array-key, mixed>  $tree
     * @param  array<string, float>  $values
     * @return array{float, float}|null
     */
    private static function onPlane(array $tree, array $values): ?array
    {
        if ($tree[0] === 'i') {
            return [0.0, 1.0];
        }
        if ($tree[0] === 'num' || $tree[0] === 'name') {
            $value = $tree[0] === 'num' ? $tree[1] : $values[$tree[1]] ?? null;

            return $value === null ? null : [$value, 0.0];
        }
        $a = self::onPlane($tree[0] === 'fn' ? $tree[2] : $tree[1], $values);
        $by = $tree[0] === 'fn' ? $tree[3] ?? null : $tree[2];
        $b = $by === null ? [0.0, 0.0] : self::onPlane($by, $values);
        if ($a === null || $b === null) {
            return null;
        }
        if ($tree[0] === 'fn' && in_array($tree[1], ['floor', 'ceil', 'factorial', ...self::PAIRED], true)) {
            // No tienen sentido fuera de los reales
            $out = abs($a[1]) < 1e-9 && abs($b[1]) < 1e-9 ? [self::whole($tree[1], $a[0], $b[0]), 0.0] : null;
        } else {
            $out = match ($tree[0]) {
                'fn' => Complex::call($tree[1], $a),
                '+' => Complex::add($a, $b), '-' => Complex::subtract($a, $b), '*' => Complex::times($a, $b), '/' => Complex::over($a, $b),
                default => Complex::power($a, $b),
            };
        }

        return $out !== null && is_finite($out[0]) && is_finite($out[1]) ? $out : null;
    }
}
