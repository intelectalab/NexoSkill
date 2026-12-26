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
    private const array FUNCTIONS = ['sin' => 'sin', 'sen' => 'sen', 'cos' => 'cos', 'tan' => 'tan', 'arcsin' => 'asin', 'arccos' => 'acos', 'arctan' => 'atan', 'ln' => 'ln', 'log' => 'log', 'exp' => 'exp'];

    /** Espacios y adornos que no cambian el valor. */
    private const array IGNORED = [',', ';', ':', '!', ' ', 'quad', 'qquad', 'left', 'right', 'displaystyle', 'limits', 'big', 'Big', 'bigl', 'bigr', 'Bigl', 'Bigr'];

    private const int MAX_DEPTH = 30;

    /** @var array<int, string> */
    private array $tokens;

    private int $at = 0;

    private int $depth = 0;

    /** @param list<string> $tokens */
    private function __construct(array $tokens)
    {
        $this->tokens = $tokens;
    }

    public static function convert(string $latex): ?string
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
        $reader = new self($tokens);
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

    private function sum(): ?string
    {
        if (++$this->depth > self::MAX_DEPTH) {
            return null;
        }
        $sign = $this->eat('-') ? '-' : '';
        $line = $this->product();
        if ($line === null) {
            return null;
        }
        $line = $sign.$line;
        while (in_array($this->next(), ['+', '-'], true)) {
            $sign = (string) $this->next();
            $this->at++;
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
            } elseif ($token === null || in_array($token, ['+', '-', ')', '}', ']', '|', '\rvert'], true)) {
                return $line;
            } else {
                $part = $this->power();
                $line = $part === null ? null : "$line*$part";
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
        if ($token === '|' || $token === '\lvert') {
            $of = $this->sum();

            return $of !== null && $this->eat($token === '|' ? '|' : '\rvert') ? "abs($of)" : null;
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
