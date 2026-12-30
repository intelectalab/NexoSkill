<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/**
 * Un texto con fórmulas visuales: «Halla \(\frac{\var{P}\var{L}}{4}\) si P = {P}».
 *
 * Fuera de \( \) las llaves son variables, como siempre. Dentro son de LaTeX, y la variable va en \var{P}.
 * Variants::fill y Variants::problem deben pasar por aquí, para no leer {PL} como una variable.
 */
final class FormulaText
{
    /** Lista cerrada: lo que no está no se guarda. */
    private const array COMMANDS = ['frac', 'dfrac', 'tfrac', 'sqrt', 'cdot', 'times', 'div', 'pm', 'mp', 'le', 'ge', 'leq', 'geq', 'ne', 'neq', 'approx', 'infty', 'to', 'rightarrow', 'Rightarrow',
        'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'ln', 'log', 'exp', 'lim', 'max', 'min', 'det', 'operatorname', 'mathrm', 'text', 'mathbf', 'vec', 'hat', 'bar', 'overline', 'dot', 'ddot',
        'int', 'iint', 'oint', 'sum', 'prod', 'partial', 'nabla', 'left', 'right', 'lvert', 'rvert', 'lVert', 'rVert', 'begin', 'end', 'quad', 'qquad', 'circ', 'degree', 'angle', 'perp', 'parallel', 'therefore', 'triangle', 'in', 'cup', 'cap', 'subset', 'forall', 'exists', 'ldots', 'cdots', 'dots', 'lfloor', 'rfloor', 'lceil', 'rceil', 'binom', 'displaystyle', 'limits', 'prime',
        'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'varepsilon', 'zeta', 'eta', 'theta', 'iota', 'kappa', 'lambda', 'mu', 'nu', 'xi', 'pi', 'rho', 'sigma', 'tau', 'upsilon', 'phi', 'varphi', 'chi', 'psi', 'omega',
        'Gamma', 'Delta', 'Theta', 'Lambda', 'Xi', 'Pi', 'Sigma', 'Phi', 'Psi', 'Omega', 'var'];

    private const array ENVIRONMENTS = ['matrix', 'pmatrix', 'bmatrix', 'vmatrix', 'cases', 'aligned', 'array'];

    private const string SEGMENT = '/\\\\\((.+?)\\\\\)/s';

    /** «$$…$$» y «\[…\]», como las escriben otros programas, pasan a la única forma que se guarda. */
    public static function normal(string $text): string
    {
        return (string) preg_replace_callback(['/\$\$(.+?)\$\$/s', '/\\\\\[(.+?)\\\\\]/s', self::SEGMENT],
            fn (array $m): string => '\\('.trim((string) preg_replace('/\s+/u', ' ', $m[1])).'\\)', $text);
    }

    /**
     * Cambia solo lo que está fuera de las fórmulas.
     *
     * @param  \Closure(string): string  $change
     */
    public static function outside(string $text, \Closure $change): string
    {
        $out = '';
        foreach (preg_split(self::SEGMENT, $text, flags: PREG_SPLIT_DELIM_CAPTURE) ?: [] as $i => $part) {
            $out .= $i % 2 === 0 ? $change($part) : "\\($part\\)";
        }

        return $out;
    }

    /**
     * Cambia solo las fórmulas, sin sus signos de apertura y cierre.
     *
     * @param  \Closure(string): string  $change
     */
    public static function inside(string $text, \Closure $change): string
    {
        return (string) preg_replace_callback(self::SEGMENT, fn (array $m): string => '\\('.$change($m[1]).'\\)', $text);
    }

    /** Lo que está mal en sus fórmulas, si hay algo. */
    public static function problem(string $text): ?string
    {
        preg_match_all(self::SEGMENT, $text, $found);
        if (count($found[1]) > 50) {
            return 'Lleva más de 50 fórmulas.';
        }
        foreach ($found[1] as $latex) {
            if (mb_strlen($latex) > 2000) {
                return 'Una fórmula es demasiado larga.';
            }
            preg_match_all('/\\\\([A-Za-z]+)/', $latex, $commands);
            foreach ($commands[1] as $command) {
                if (! in_array($command, self::COMMANDS, true)) {
                    return "La fórmula usa «{$command}», que no se admite.";
                }
            }
            preg_match_all('/\\\\(?:begin|end)\{([^}]*)\}/', $latex, $places);
            foreach ($places[1] as $place) {
                if (! in_array($place, self::ENVIRONMENTS, true)) {
                    return "La fórmula usa «{$place}», que no se admite.";
                }
            }
        }

        return null;
    }

    /**
     * Cambia cada parte por separado.
     *
     * @param  \Closure(string): string  $plain  el texto de fuera, con la regla de siempre
     * @param  \Closure(string): string  $value  de una variable o cuenta, como «P*L», a su número
     */
    public static function map(string $text, \Closure $plain, \Closure $value): string
    {
        $out = '';
        foreach (preg_split(self::SEGMENT, $text, flags: PREG_SPLIT_DELIM_CAPTURE) ?: [] as $i => $part) {
            $out .= $i % 2 === 0 ? $plain($part) : '\\('.preg_replace_callback('/\\\\var\{([^{}]+)\}/', fn (array $m): string => self::number($value($m[1])), $part).'\\)';
        }

        return $out;
    }

    /** Un negativo va entre paréntesis: «2 · (-3)» y «(-3)²» se leen bien. */
    private static function number(string $value): string
    {
        return str_starts_with($value, '-') || str_starts_with($value, '−') ? "\\left($value\\right)" : "{{$value}}";
    }
}
