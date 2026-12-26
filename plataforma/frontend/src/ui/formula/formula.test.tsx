import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { FormulaField } from '../FormulaField';
import type { MathBoxProps } from './MathBox';
import { tidyLatex, toLatex } from './toLatex';
import { VisualFormula } from './VisualFormula';

// El de verdad mide letras, y jsdom no puede: aquí es un campo donde se escribe LaTeX
vi.mock('./MathBox', () => ({
  default: function Box(p: MathBoxProps) {
    p.onReady({ insert: (latex) => p.onChange(p.value + latex), focus: () => undefined });
    return (
      <input
        aria-labelledby={p.labelledBy}
        aria-invalid={p.invalid}
        value={p.value}
        onChange={(e) => p.onChange(e.target.value)}
        onKeyDown={(e) => p.onKeyDown?.(e.nativeEvent)}
      />
    );
  },
}));
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
};

let line: () => Response;
beforeEach(() => {
  localStorage.clear();
  line = () => Response.json({ data: { line: '((P*L)/(4))' } });
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(line())),
  );
});
afterEach(cleanup);

function Answer({ visual = true, start = '' }: { visual?: boolean; start?: string }) {
  const [text, setText] = useState(start);
  return (
    <>
      <FormulaField visual={visual} label="Tu respuesta" value={text} onValue={setText} />
      <output>{text}</output>
    </>
  );
}
const sent = () => screen.getByRole('status').textContent;

it.each([
  ['x^2 + 1', 'x^{2}+1'],
  ['P*L/4', '\\frac{PL}{4}'],
  ['3*4', '3\\cdot 4'],
  ['2*a*x', '2ax'],
  // «a1» puede ser un nombre: queda junto, como estaba
  ['sqrt(a1)', '\\sqrt{a1}'],
  ['-2,5e^(-t/3)', '-2{,}5e^{\\frac{-t}{3}}'],
  ['sen(2x)', '\\operatorname{sen}\\left(2x\\right)'],
  ['asin(x)', '\\arcsin\\left(x\\right)'],
  ['x = 2 o x = -3', 'x=2\\text{ o }x=-3'],
  ['(x + {a})^2 - {a*a}', '\\left(x+\\var{a}\\right)^{2}-\\var{a*a}'],
  ['{2*a}x', '\\var{2*a}x'],
  ['área = base', null],
  ['x +', null],
])('abre dibujada la que estaba escrita: %s', (text, latex) => {
  expect(toLatex(text)).toBe(latex);
});

it('quita lo que el editor agrega y no se guarda', () => {
  expect(tidyLatex('\\exponentialE^{x}+\\frac{\\placeholder{}}{2}')).toBe('e^{x}+\\frac{}{2}');
});

it('el alumno la escribe viéndola, y puede pasar a texto sin perderla', async () => {
  const user = userEvent.setup();
  render(<Answer />);
  await screen.findByRole('button', { name: 'Escribir como texto' });
  await user.click(screen.getByRole('button', { name: 'Fracción' }));
  expect(sent()).toBe('\\(\\frac{#@}{#?}\\)');
  await user.clear(screen.getByLabelText('Tu respuesta'));
  expect(sent()).toBe('');
  await user.type(screen.getByLabelText('Tu respuesta'), 'PL/4');
  expect(sent()).toBe('\\(PL/4\\)');

  await user.click(screen.getByRole('button', { name: 'Escribir como texto' }));
  await waitFor(() => expect(screen.getByLabelText('Tu respuesta')).toHaveValue('((P*L)/(4))'));
  expect(sent()).toBe('((P*L)/(4))');
  // Y de vuelta
  await user.click(screen.getByRole('button', { name: 'Usar el editor visual' }));
  expect(await screen.findByLabelText('Tu respuesta')).toHaveValue('\\left(\\frac{PL}{4}\\right)');
});

it('quien prefiere escribir como texto empieza así la próxima vez', async () => {
  localStorage.setItem('nexo:formulas', 'texto');
  render(<Answer />);
  await userEvent.type(screen.getByLabelText('Tu respuesta'), 'x^2');
  expect(sent()).toBe('x^2');
});

it('ya respondida se ve dibujada', () => {
  render(
    <FormulaField visual disabled label="Tu respuesta" value={'\\(x^2\\)'} onValue={vi.fn()} />,
  );
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.getByText('Tu respuesta')).toBeInTheDocument();
});

it('el docente la arma en su ventana y se guarda como texto; si no se puede calcular, se lo dice', async () => {
  const user = userEvent.setup();
  line = () =>
    Response.json(
      { errors: { latex: ['Esta fórmula se puede mostrar, pero no calcular.'] } },
      { status: 422 },
    );
  render(<Answer visual={false} />);
  await user.click(screen.getByRole('button', { name: 'Editor de fórmulas' }));
  await user.click(await screen.findByRole('button', { name: 'Insertar' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Escribe una fórmula.');
  await user.click(screen.getByRole('tab', { name: 'Cálculo' }));
  await user.click(screen.getByRole('button', { name: 'Infinito' }));
  await user.click(screen.getByRole('button', { name: 'Insertar' }));
  expect(await screen.findByText(/pero no calcular/)).toBeInTheDocument();
  expect(sent()).toBe('');
  line = () => Response.json({ data: { line: 'x^(2)' } });
  await user.click(screen.getByRole('button', { name: 'Insertar' }));
  await waitFor(() => expect(sent()).toBe('x^(2)'));
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('no deja insertar con una casilla vacía, y ofrece las variables de la pregunta', async () => {
  const user = userEvent.setup();
  const done = vi.fn(() => null);
  render(
    <VisualFormula
      latex=""
      variables={['P', 'L']}
      onDone={done}
      onClose={vi.fn()}
      otherwise={null}
    />,
  );
  const box = await screen.findByLabelText('Fórmula');
  await user.click(box);
  await user.paste('\\frac{}{4}');
  await user.click(screen.getByRole('button', { name: 'Insertar' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Quedó una casilla vacía.');
  await user.clear(box);
  await user.click(screen.getByRole('button', { name: 'P' }));
  await user.click(screen.getByRole('button', { name: 'L' }));
  await user.type(box, '{Enter}');
  expect(done).toHaveBeenCalledWith('\\var{P}\\var{L}');
});
