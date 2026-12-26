import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { LatexFormula } from './LatexFormula';

const drawn = (latex: string) => render(<LatexFormula latex={latex} />).container;

describe('fórmula de LaTeX', () => {
  it.each([
    ['M=\\frac{PL}{4}', 'mfrac'],
    ['\\int_0^1 x^2\\,dx', 'msubsup'],
    ['\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}', 'mtable'],
    ['\\sqrt[3]{x+1}', 'mroot'],
    ['\\frac{\\var{P}}{4}', 'mfrac'],
  ])('dibuja %s', (latex, tag) => {
    expect(drawn(latex).querySelector(`math ${tag}`)).not.toBeNull();
  });

  it('no deja estilos ni direcciones', () => {
    const box = drawn('\\begin{cases}x+y=2\\\\x-y=0\\end{cases}');
    expect(box.querySelectorAll('[style],[href],script')).toHaveLength(0);
  });

  it.each(['\\frac{1', '\\href{javascript:alert(1)}{x}', '\\noexiste{x}'])(
    'si no se entiende %s, la muestra como se escribió',
    (latex) => {
      const box = drawn(latex);
      expect(box.querySelector('math')).toBeNull();
      expect(box.textContent).toBe(latex);
    },
  );
});
