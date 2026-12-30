<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/**
 * Pasa una fórmula de LaTeX, como la entrega el editor visual o como viene de Moodle, a la escritura en línea
 * que ya entienden Formula y el servicio de matemática: \frac{PL}{4} → ((P*L)/(4)).
 *
 * Solo admite lo que se puede calcular. Lo demás (integrales, matrices, sumatorias) da null: se dibuja, no se corrige.
 */
final class LatexToLine
{
    private const array FUNCTIONS = ['sin' => 'sin', 'sen' => 'sen', 'cos' => 'cos', 'tan' => 'tan', 'arcsin' => 'asin', 'arccos' => 'acos', 'arctan' => 'atan', 'ln' => 'ln', 'log' => 'log', 'exp' => 'exp',
        'sinh' => 'sinh', 'senh' => 'sinh', 'cosh' => 'cosh', 'tanh' => 'tanh', 'asinh' => 'asinh', 'acosh' => 'acosh', 'atanh' => 'atanh',
        'arcsinh' => 'asinh', 'arccosh' => 'acosh', 'arctanh' => 'atanh', 'floor' => 'floor', 'ceil' => 'ceil', 'factorial' => 'factorial', 'mod' => 'mod', 'comb' => 'comb'];

    /** Lo que encierran y cómo se escribe en línea. */
    private const array AROUND = ['|' => ['|', 'abs'], '\lvert' => ['\rvert', 'abs'], '\lfloor' => ['\rfloor', 'floor'], '\lceil' => ['\rceil', 'ceil']];

    /** Espacios y adornos que no cambian el valor. */
    private const array IGNORED = [',', ';', ':', '!', ' ', 'quad', 'qquad', 'left', 'right', 'displaystyle', 'limits', 'big', 'Big', 'bigl', 'bigr', 'Bigl', 'Bigr'];

    private const int MAX_DEPTH = 30;

    /** @var array<int, string> */
    private array $tokens;

    private int $at = 0;

    private int $depth = 0;

    /**
     * @param  list<string>  $tokens
     * @param  bool  $both  si admite «±»
     */
    private function __construct(array $tokens, private readonly bool $both)
    {
        $this->tokens = $tokens;
    }

    /**
     * Lo que se escribe en un renglón: una fórmula, una igualdad como «y(x) = …» o varias respuestas, «x = 2 o x = 3».
     */
    public static function sentence(string $latex): ?string
    {
        if (mb_strlen($latex) > 2000) {
            return null;
        }
        $out = [];
        foreach (preg_split('/\\\\(?:text|mathrm)\{\s*[oóuy]\s*\}|\\\\(?:lor|vee)(?![A-Za-z])|(?<!\\\\);/u', $latex) ?: [] as $part) {
            $sides = [];
            foreach (explode('=', $part) as $i => $side) {
                // «v(t) =» solo dice de qué función se habla
                $name = $i === 0 && preg_match('/^\s*([A-Za-z])\s*(?:\\\\left)?\(\s*([A-Za-z])\s*(?:\\\\right)?\)\s*$/', $side, $m) === 1 && str_contains($part, '=');
                $line = $name ? "{$m[1]}({$m[2]})" : self::convert($side, true);
                if ($line === null) {
                    return null;
                }
                $sides[] = $line;
            }
            $out[] = implode(' = ', $sides);
        }
        $line = implode(' o ', $out);

        return mb_strlen($line) <= 200 ? $line : null;
    }

    public static function convert(string $latex, bool $both = false): ?string
    {
        if (mb_strlen($latex) > 2000 || preg_match_all('/\\\\[A-Za-z]+|\\\\.|\d+(?:(?:\{,\}|[.,])\d+)?|[A-Za-z]|[-+*\/^_(){}\[\]|=<>]|\S/u', $latex, $found) === false) {
            return null;
        }
        $tokens = [];
        foreach ($found[0] as $token) {
            if ($token[0] !== '\\' || ! in_array(substr($token, 1), self::IGNORED, true)) {
                $tokens[] = $token;
            }
        }
        $reader = new self($tokens, $both);
        $line = $reader->sum();

        return $line !== null && $reader->at === count($reader->tokens) && strlen($line) <= 200 ? $line : null;
    }

    private function next(): ?string
    {
        return $this->tokens[$this->at] ?? null;
    }

    private function eat(string $token): bool
    {
        if ($this->next() !== $token) {
            return false;
        }
        $this->at++;

        return true;
    }

    private function sign(): string
    {
        $sign = ['-' => '-', '+' => '+', '\pm' => $this->both ? '±' : ''][$this->next() ?? ''] ?? '';
        $this->at += $sign === '' ? 0 : 1;

        return $sign;
    }

    private function sum(): ?string
    {
        if (++$this->depth > self::MAX_DEPTH) {
            return null;
        }
        $sign = $this->sign();
        $line = $this->product();
        if ($line === null) {
            return null;
        }
        $line = $sign.$line;
        while (($sign = $this->sign()) !== '') {
            $part = $this->product();
            if ($part === null) {
                return null;
            }
            $line .= $sign.$part;
        }
        $this->depth--;

        return $line;
    }

    private function product(): ?string
    {
        $line = $this->power();
        while ($line !== null) {
            $token = $this->next();
            if (in_array($token, ['\cdot', '\times', '*'], true)) {
                $this->at++;
                $part = $this->eat('-') ? self::wrapped('-', $this->power()) : $this->power();
                $line = $part === null ? null : "$line*$part";
            } elseif (in_array($token, ['/', '\div'], true)) {
                $this->at++;
                $part = $this->power();
                $line = $part === null ? null : "$line/$part";
            } elseif ($token === null || in_array($token, ['+', '-', '\pm', ')', '}', ']', '|', '\rvert', '\rfloor', '\rceil', ','], true)) {
                return $line;
            } else {
                // «R1» sin subíndice puede ser el nombre R1: lo decide quien conoce las letras
                $joint = ctype_digit($token) && preg_match('/(?<![A-Za-z0-9])[A-Za-z]$/', $line) === 1 ? '' : '*';
                $part = $this->power();
                $line = $part === null ? null : $line.$joint.$part;
            }
        }

        return null;
    }

    private static function wrapped(string $sign, ?string $line): ?string
    {
        return $line === null ? null : "($sign$line)";
    }

    private function power(): ?string
    {
        $base = $this->atom();
        while ($base !== null && $this->eat('!')) {
            $base = "factorial($base)";
        }
        if ($base === null || ! $this->eat('^')) {
            return $base;
        }
        $by = $this->argument();

        return $by === null ? null : "$base^($by)";
    }

    /** Lo que sigue a ^ o a \frac: un grupo entre llaves o un solo signo. */
    private function argument(): ?string
    {
        if ($this->eat('{')) {
            $line = $this->sum();

            return $this->eat('}') ? $line : null;
        }
        $token = $this->next();
        // \frac12 es 1/2: un número suelto aporta una sola cifra
        if ($token !== null && preg_match('/^\d{2,}$/', $token) === 1) {
            $this->tokens[$this->at] = substr($token, 1);

            return $token[0];
        }

        return $this->atom();
    }

    private function atom(): ?string
    {
        $token = $this->next();
        if ($token === null) {
            return null;
        }
        $this->at++;
        if (ctype_digit($token[0])) {
            return str_replace(['{,}', ','], '.', $token);
        }
        if (preg_match('/^[A-Za-z]$/', $token) === 1) {
            return $this->indexed($token);
        }
        if ($token === '\pi') {
            return 'pi';
        }
        if ($token === '\frac' || $token === '\dfrac' || $token === '\tfrac') {
            [$up, $down] = [$this->argument(), $this->argument()];

            return $up === null || $down === null ? null : "(($up)/($down))";
        }
        if ($token === '\sqrt') {
            $index = null;
            if ($this->eat('[')) {
                $index = $this->sum();
                if ($index === null || ! $this->eat(']')) {
                    return null;
                }
            }
            $of = $this->argument();

            return $of === null ? null : ($index === null ? "sqrt($of)" : "(($of)^(1/($index)))");
        }
        if ($token === '(' || $token === '{') {
            $of = $this->sum();

            return $of !== null && $this->eat($token === '(' ? ')' : '}') ? "($of)" : null;
        }
        if (isset(self::AROUND[$token])) {
            [$close, $name] = self::AROUND[$token];
            $of = $this->sum();

            return $of !== null && $this->eat($close) ? "$name($of)" : null;
        }
        if ($token === '\binom') {
            [$n, $k] = [$this->argument(), $this->argument()];

            return $n === null || $k === null ? null : "comb($n, $k)";
        }
        if (in_array($token, ['\operatorname', '\mathrm'], true) && $this->eat('{')) {
            $name = '';
            while ($this->next() !== null && preg_match('/^[A-Za-z]$/', (string) $this->next()) === 1) {
                $name .= $this->next();
                $this->at++;
            }

            return $this->eat('}') && isset(self::FUNCTIONS[$name]) ? $this->call(self::FUNCTIONS[$name]) : null;
        }
        $name = self::FUNCTIONS[substr($token, 1)] ?? null;

        return $token[0] === '\\' && $name !== null ? $this->call($name) : null;
    }

    /** sin 2x, sin(2x) y sin^2 x. */
    private function call(string $name): ?string
    {
        if ($name === 'mod' || $name === 'comb') {
            return $this->pair($name);
        }
        $by = null;
        if ($this->eat('^')) {
            $by = $this->argument();
            // sin^{-1} se lee de dos maneras: mejor preguntar que adivinar
            if ($by === null || str_starts_with($by, '-')) {
                return null;
            }
        }
        if ($this->next() === '_') {
            return null;
        }
        if ($this->next() === '(' || $this->next() === '{') {
            $of = $this->atom();
        } else {
            $of = null;
            // Sin paréntesis toma lo que sigue pegado: sin 2x es sin(2x)
            while (($token = $this->next()) !== null && preg_match('/^(\d.*|[A-Za-z]|\\\\pi|\\\\d?frac|\\\\sqrt)$/', $token) === 1) {
                $part = $this->power();
                if ($part === null) {
                    return null;
                }
                $of = $of === null ? $part : "$of*$part";
            }
        }
        if ($of === null) {
            return null;
        }

        return $by === null ? "$name($of)" : "($name($of))^($by)";
    }

    /** mod(7, 3): aquí la coma separa los dos datos, aunque llegue pegada como la de un decimal. */
    private function pair(string $name): ?string
    {
        if (! $this->eat('(')) {
            return null;
        }
        for ([$i, $depth] = [$this->at, 1]; $i < count($this->tokens) && $depth > 0; $i++) {
            $token = $this->tokens[$i];
            $depth += ['(' => 1, ')' => -1][$token] ?? 0;
            if ($depth === 1 && preg_match('/^(\d+),(\d+)$/', $token, $m) === 1) {
                array_splice($this->tokens, $i, 1, [$m[1], ',', $m[2]]);
            }
        }
        $first = $this->sum();
        $second = $first !== null && $this->eat(',') ? $this->sum() : null;

        return $second !== null && $this->eat(')') ? "$name($first, $second)" : null;
    }

    /** R_1 es R1. Con un subíndice de letras no hay cómo escribirla en línea. */
    private function indexed(string $letter): ?string
    {
        if (! $this->eat('_')) {
            return $letter;
        }
        $braced = $this->eat('{');
        $index = (string) $this->next();
        $this->at++;

        return preg_match('/^\d$/', $index) === 1 && (! $braced || $this->eat('}')) ? $letter.$index : null;
    }
}
