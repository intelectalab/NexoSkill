import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

import { Formula } from '../../ui/Formula';
import { toLatex } from '../../ui/formula/toLatex';
import { readFormula } from '../../ui/readFormula';
import { kinds } from '.';
import type { AnyKind } from './define';

afterEach(cleanup);

const kind = (code: string) => kinds[code] as AnyKind;

/** El formulario de un tipo, vivo. Devuelve lo que lleva escrito. */
function form(code: string, start: object = {}) {
  const now: { value: Record<string, unknown> } = { value: {} };
  const { Form, empty } = kind(code);
  function Live() {
    const [value, setValue] = useState<object>({ ...(empty as object), ...start });
    now.value = value as Record<string, unknown>;
    return <Form value={value} onChange={(next) => setValue(next as object)} errors={{}} />;
  }
  render(<Live />);
  return now;
}
function answer(code: string, prompt: object, value: object | null = null) {
  const onChange = vi.fn();
  const { Answer } = kind(code);
  render(
    <Answer prompt={prompt} value={value} onChange={onChange} disabled={false} discarded={[]} />,
  );
  return onChange;
}

it('el criterio está a la vista con su ayuda, y lo demás, plegado', async () => {
  const user = userEvent.setup();
  const now = form('symbolic');
  const criterion = screen.getByLabelText('Cómo se compara');
  expect(criterion).toHaveValue('equivalent');
  expect(criterion).toHaveAccessibleDescription(/simplificar o factorizar/);
  await user.selectOptions(criterion, 'exact');
  expect(now.value.criterion).toBe('exact');
  expect(criterion).toHaveAccessibleDescription(/no se acepta 2\/4/);
  expect(within(criterion).getByText('Ecuaciones equivalentes')).toBeInTheDocument();

  const more = screen.getByText('Más opciones').closest('details') as HTMLDetailsElement;
  expect(more.open).toBe(false);
  for (const name of [/llevar \+ C/, /números positivos/, 'Con números complejos'])
    expect(within(more).getByLabelText(name)).toHaveAccessibleDescription();
  expect(within(more).getByLabelText('Dónde escribe el alumno')).toHaveAccessibleDescription();
});

it('una pregunta de antes abre como siempre fue', () => {
  form('value_set', { ordered: undefined, repeats: undefined });
  expect(screen.getByLabelText('El orden importa')).not.toBeChecked();
  expect(screen.getByLabelText('Las repeticiones importan')).toBeChecked();
  cleanup();
  form('value_set');
  expect(screen.getByLabelText('Las repeticiones importan')).not.toBeChecked();
});

it('el margen se mide en porcentaje o en la unidad del resultado', async () => {
  const user = userEvent.setup();
  const now = form('quantity');
  await user.selectOptions(screen.getByLabelText('Cómo se mide el margen'), 'absolute');
  expect(now.value.tolerance_type).toBe('absolute');
  expect(screen.getByLabelText('Margen de error, en la unidad del resultado')).toBeInTheDocument();
  cleanup();
  const number = form('numeric');
  expect(screen.getByLabelText('Margen de error (opcional)')).toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('Cómo se mide el margen'), 'percent');
  expect(number.value.tolerance_type).toBe('percent');
  expect(screen.getByLabelText('Margen de error, en %')).toBeInTheDocument();
});

it('en texto simple no hay botones ni dibujo que den pistas; en ventana, el botón del editor', async () => {
  const user = userEvent.setup();
  const onChange = answer('symbolic', { letters: ['x'], constant: false, field: 'plain' });
  await user.type(screen.getByLabelText('Tu respuesta'), 'x');
  expect(onChange).toHaveBeenCalledWith({ text: 'x' });
  expect(screen.queryAllByRole('button')).toHaveLength(0);
  cleanup();
  answer(
    'symbolic',
    { letters: ['x'], constant: false, field: 'plain' },
    {
      text: 'x^2/4',
    },
  );
  expect(document.querySelector('math')).toBeNull();
  cleanup();
  answer('symbolic', { letters: ['x'], constant: false, field: 'window' });
  expect(screen.getByRole('button', { name: 'Editor de fórmulas' })).toBeInTheDocument();
});

it('al alumno se le dice cómo escribirla', () => {
  answer('symbolic', { letters: ['x'], constant: false, criterion: 'equation' });
  expect(screen.getByText(/Escribe una ecuación/)).toBeInTheDocument();
  cleanup();
  answer('letter_formula', { letters: ['R', 'w'], criterion: 'exact', complex: true });
  expect(screen.getByText(/importa la forma.*imaginaria es i/)).toBeInTheDocument();
  cleanup();
  answer('value_set', { ordered: true });
  expect(screen.getByText(/Escríbelos en orden\./)).toBeInTheDocument();
});

it('el determinante se responde con un número, y un sistema, incógnita por incógnita', async () => {
  const user = userEvent.setup();
  const given = [
    [
      ['1', '2', '3'],
      ['0', '1', '1 + 2i'],
    ],
  ];
  const number = answer('matrix', { rows: 1, columns: 1, given, operation: 'determinant' });
  await user.type(screen.getByLabelText('Tu respuesta'), '7');
  expect(number).toHaveBeenCalledWith({ cells: [['7']] });
  cleanup();
  const system = answer('matrix', { rows: 2, columns: 1, given, operation: 'solve' });
  await user.type(screen.getByLabelText('Incógnita 2'), '5');
  expect(system).toHaveBeenCalledWith({ cells: [[''], ['5']] });
});

it('las matrices llegan a 6 por 6', async () => {
  const now = form('matrix', { operation: 'rank', given: [{ cells: [['1']] }] });
  await userEvent.selectOptions(screen.getByLabelText('Columnas'), '6');
  expect(now.value.given).toEqual([{ cells: [['1', '', '', '', '', '']] }]);
});

it.each([
  ['sinh(x)', '\\sinh\\left(x\\right)', 'sinh(x)'],
  ['senh(x)', '\\sinh\\left(x\\right)', 'sinh(x)'],
  ['2acosh(x)', '2\\operatorname{acosh}\\left(x\\right)', '2acosh(x)'],
  ['floor(x/2)', '\\lfloor \\frac{x}{2}\\rfloor ', '⌊x2⌋'],
  ['ceil(2,5)', '\\lceil 2{,}5\\rceil ', '⌈2,5⌉'],
  ['factorial(n)', 'n!', 'n!'],
  ['factorial(n+1)/2', '\\frac{\\left(n+1\\right)!}{2}', '(n+1)!2'],
  ['comb(5,2)', '\\binom{5}{2}', '(52)'],
  ['mod(7, 3)', '\\operatorname{mod}\\left(7,3\\right)', '(7\u00A0mod\u00A03)'],
])('lee y dibuja %s', (text, latex, shown) => {
  expect(toLatex(text)).toBe(latex);
  expect(render(<Formula text={text} />).container.textContent).toBe(shown);
});

it('sin paréntesis, «mod» son letras; y a medias no se dibuja', () => {
  expect(readFormula('mod')).not.toBeNull();
  for (const text of ['mod(5)', 'comb(1,2,3)', '2,5,3', 'floor()'])
    expect(readFormula(text)).toBeNull();
});
