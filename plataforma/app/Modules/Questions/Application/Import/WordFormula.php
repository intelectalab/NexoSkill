<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use DOMElement;

/** Una fórmula del editor de ecuaciones de Word, escrita como las guarda la plataforma. */
final class WordFormula
{
    private const array SIGNS = [
        '×' => '\times ', '÷' => '\div ', '±' => '\pm ', '∓' => '\mp ', '·' => '\cdot ', '⋅' => '\cdot ', '≤' => '\le ', '≥' => '\ge ', '≠' => '\ne ', '≈' => '\approx ', '∞' => '\infty ',
        '→' => '\to ', '⇒' => '\Rightarrow ', '∂' => '\partial ', '∇' => '\nabla ', '∈' => '\in ', '∪' => '\cup ', '∩' => '\cap ', '⊂' => '\subset ', '∀' => '\forall ', '∃' => '\exists ', '∠' => '\angle ',
        '⊥' => '\perp ', '∥' => '\parallel ', '∴' => '\therefore ', '…' => '\ldots ', '⋯' => '\cdots ', '°' => '^{\circ}', '−' => '-', '′' => '\prime ', '∫' => '\int ', '∑' => '\sum ', '∏' => '\prod ', '∬' => '\iint ', '∮' => '\oint ',
        'α' => '\alpha ', 'β' => '\beta ', 'γ' => '\gamma ', 'δ' => '\delta ', 'ε' => '\varepsilon ', 'ϵ' => '\epsilon ', 'ζ' => '\zeta ', 'η' => '\eta ', 'θ' => '\theta ', 'ι' => '\iota ', 'κ' => '\kappa ', 'λ' => '\lambda ',
        'μ' => '\mu ', 'µ' => '\mu ', 'ν' => '\nu ', 'ξ' => '\xi ', 'π' => '\pi ', 'ρ' => '\rho ', 'σ' => '\sigma ', 'τ' => '\tau ', 'υ' => '\upsilon ', 'φ' => '\varphi ', 'ϕ' => '\phi ', 'χ' => '\chi ', 'ψ' => '\psi ', 'ω' => '\omega ',
        'Γ' => '\Gamma ', 'Δ' => '\Delta ', 'Θ' => '\Theta ', 'Λ' => '\Lambda ', 'Ξ' => '\Xi ', 'Π' => '\Pi ', 'Σ' => '\Sigma ', 'Φ' => '\Phi ', 'Ψ' => '\Psi ', 'Ω' => '\Omega ',
        '{' => '\{', '}' => '\}', '%' => '\%', '#' => '\#', '&' => '\&', '_' => '\_', '\\' => '',
    ];

    private const array FUNCTIONS = ['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'ln', 'log', 'exp', 'lim', 'max', 'min', 'det'];

    private const array ACCENTS = ["\u{0302}" => 'hat', "\u{0305}" => 'overline', "\u{0304}" => 'bar', "\u{20D7}" => 'vec', "\u{0307}" => 'dot', "\u{0308}" => 'ddot', '' => 'hat'];

    /** @return string|null null si trae algo que no se sabe escribir: es mejor decirlo que dejarla a medias */
    public static function read(DOMElement $formula): ?string
    {
        try {
            $latex = trim((new self)->inside($formula));
        } catch (NotConverted) {
            return null;
        }

        return $latex === '' ? null : $latex;
    }

    private function inside(?DOMElement $node): string
    {
        $out = '';
        foreach ($node->childNodes ?? [] as $child) {
            $out .= $child instanceof DOMElement ? $this->piece($child) : '';
        }

        return $out;
    }

    private function piece(DOMElement $n): string
    {
        $part = fn (string $name): string => trim($this->inside(self::child($n, $name)));
        $base = fn (): string => ($e = $part('e')) !== '' && mb_strlen($e) > 1 && preg_match('/^\\\\[A-Za-z]+$/', $e) !== 1 ? "{{$e}}" : $e;

        return match ($n->localName) {
            'r' => $this->text($n),
            'oMath', 'e', 'box', 'borderBox' => $n->localName === 'oMath' || $n->localName === 'e' ? $this->inside($n) : $part('e'),
            'f' => self::option($n, 'fPr', 'type') === 'lin' ? "{$part('num')}/{$part('den')}" : "\\frac{{$part('num')}}{{$part('den')}}",
            'sSup' => "{$base()}^{{$part('sup')}}",
            'sSub' => "{$base()}_{{$part('sub')}}",
            'sSubSup' => "{$base()}_{{$part('sub')}}^{{$part('sup')}}",
            'sPre' => "{}_{{$part('sub')}}^{{$part('sup')}}{$part('e')}",
            'rad' => $part('deg') === '' ? "\\sqrt{{$part('e')}}" : "\\sqrt[{$part('deg')}]{{$part('e')}}",
            'nary' => trim(self::SIGNS[self::option($n, 'naryPr', 'chr') ?? '∫'] ?? throw new NotConverted('Un operador que no se admite.'))
                .($part('sub') === '' ? '' : "_{{$part('sub')}}").($part('sup') === '' ? '' : "^{{$part('sup')}}")." {$part('e')}",
            'func' => trim($this->name($part('fName'))).' '.$part('e'),
            'limLow' => "{$part('e')}_{{$part('lim')}}",
            'limUpp' => "{$part('e')}^{{$part('lim')}}",
            'acc' => '\\'.(self::ACCENTS[self::option($n, 'accPr', 'chr') ?? ''] ?? throw new NotConverted('Un signo que no se admite.'))."{{$part('e')}}",
            'bar' => "\\overline{{$part('e')}}",
            'd' => $this->fence($n),
            'm' => '\begin{matrix}'.implode(' \\\\ ', array_map(fn (DOMElement $row): string => implode(' & ', array_map(fn (DOMElement $e): string => trim($this->inside($e)), self::children($row, 'e'))), self::children($n, 'mr'))).'\end{matrix}',
            'eqArr' => '\begin{aligned}'.implode(' \\\\ ', array_map(fn (DOMElement $e): string => trim($this->inside($e)), self::children($n, 'e'))).'\end{aligned}',
            // Cómo se ve, no qué dice
            'rPr', 'ctrlPr', 'fPr', 'sSupPr', 'sSubPr', 'sSubSupPr', 'sPrePr', 'radPr', 'naryPr', 'funcPr', 'limLowPr', 'limUppPr', 'accPr', 'barPr', 'dPr', 'mPr', 'eqArrPr', 'boxPr', 'borderBoxPr', 'argPr', 'oMathParaPr', 'proofErr', 'bookmarkStart', 'bookmarkEnd', 'del' => '',
            'ins' => $this->inside($n),
            default => throw new NotConverted("La fórmula usa «{$n->localName}»."),
        };
    }

    private function text(DOMElement $run): string
    {
        $text = '';
        foreach (self::children($run, 't') as $t) {
            $text .= $t->textContent;
        }
        // Las letras de Word pueden venir ya en cursiva o negrita: 𝑥 es la misma x
        $text = (string) preg_replace_callback('/[\x{1D400}-\x{1D7FF}]/u', fn (array $m): string => (string) \Normalizer::normalize($m[0], \Normalizer::FORM_KC), $text);

        return $this->name(strtr($text, self::SIGNS));
    }

    /** «sen» y «sin» son funciones, no letras que se multiplican. */
    private function name(string $text): string
    {
        $text = (string) preg_replace('/(?<![A-Za-z\\\\])(?:'.implode('|', self::FUNCTIONS).')(?![A-Za-z])/', '\\\\$0 ', $text);

        return (string) preg_replace('/(?<![A-Za-z\\\\{])(sen|tg|arcsen|arctg|mod)(?![A-Za-z])/', '\\operatorname{$1} ', $text);
    }

    private function fence(DOMElement $n): string
    {
        $sign = fn (string $s): string => ['{' => '\{', '}' => '\}', '' => '.', '|' => '|', '‖' => '\rVert'][$s] ?? $s;
        $items = array_map(fn (DOMElement $e): string => trim($this->inside($e)), self::children($n, 'e'));

        return '\left'.$sign(self::option($n, 'dPr', 'begChr') ?? '(').implode(self::option($n, 'dPr', 'sepChr') ?? '|', $items).'\right'.$sign(self::option($n, 'dPr', 'endChr') ?? ')');
    }

    /** El valor de una propiedad; null si no la trae. */
    private static function option(DOMElement $n, string $of, string $name): ?string
    {
        $found = ($properties = self::child($n, $of)) === null ? null : self::child($properties, $name);

        return $found?->getAttributeNS((string) $found->namespaceURI, 'val');
    }

    private static function child(DOMElement $n, string $name): ?DOMElement
    {
        return self::children($n, $name)[0] ?? null;
    }

    /** @return list<DOMElement> */
    private static function children(DOMElement $n, string $name): array
    {
        $found = [];
        foreach ($n->childNodes as $child) {
            if ($child instanceof DOMElement && $child->localName === $name) {
                $found[] = $child;
            }
        }

        return $found;
    }
}
