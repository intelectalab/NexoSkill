import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { type Question } from './generators';
import { Build, Order, Pairs, Pop, Shadow, Sort } from './Mechanics';

type Of<K extends Question['kind']> = Extract<Question, { kind: K }>;
const on = { onRight: vi.fn(), onStep: vi.fn(), onSlip: vi.fn() };
const told = () => [on.onStep, on.onSlip, on.onRight].map((f) => f.mock.calls.length);
const touch = (name: string) => userEvent.click(screen.getByRole('button', { name }));
beforeEach(() => Object.values(on).forEach((f) => f.mockClear()));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('canastas: una cosa y su lugar; en el equivocado vuelve a su sitio', async () => {
  const question: Of<'sort'> = {
    kind: 'sort',
    say: '',
    baskets: [
      { name: 'agua', place: 'water' },
      { name: 'tierra', place: 'land' },
    ],
    things: [
      { shown: { type: 'picture', drawing: 'fish' }, basket: 0 },
      { shown: { type: 'picture', drawing: 'cat' }, basket: 1 },
    ],
  };
  render(<Sort question={question} {...on} />);
  // Sin elegir nada no pasa nada
  await touch('Canasta: agua');
  expect(told()).toEqual([0, 0, 0]);
  await touch('pez');
  await touch('Canasta: tierra');
  expect(told()).toEqual([0, 1, 0]);
  await touch('pez');
  await touch('Canasta: agua');
  expect(screen.queryByRole('button', { name: 'pez' })).not.toBeInTheDocument();
  await touch('gato');
  await touch('Canasta: tierra');
  expect(told()).toEqual([1, 1, 1]);
});

it('sombras: cada dibujo con la suya', async () => {
  const question: Of<'shadow'> = {
    kind: 'shadow',
    say: '',
    drawings: ['cat', 'fish'],
    shadows: ['fish', 'cat'],
  };
  render(<Shadow question={question} {...on} />);
  await touch('gato');
  await touch('Sombra de pez');
  await touch('gato');
  await touch('Sombra de gato');
  await touch('pez');
  await touch('Sombra de pez');
  expect(told()).toEqual([1, 1, 1]);
});

it('parejas: dos distintas se tapan solas y no cuentan como error', () => {
  vi.useFakeTimers();
  render(
    <Pairs question={{ kind: 'pairs', say: '', cards: ['cat', 'fish', 'cat', 'fish'] }} {...on} />,
  );
  const turn = (n: number) => act(() => screen.getAllByRole('button')[n - 1]?.click());
  turn(1);
  turn(2);
  // Mientras se miran, no se abre una tercera
  turn(3);
  expect(screen.getAllByRole('button', { name: /^Tarjeta/ })).toHaveLength(2);
  act(() => {
    vi.advanceTimersByTime(1200);
  });
  expect(screen.getAllByRole('button', { name: /^Tarjeta/ })).toHaveLength(4);
  [1, 3, 2, 4].forEach(turn);
  expect(told()).toEqual([1, 0, 1]);
});

it('en orden: del menor al mayor', async () => {
  const text = (value: string, place: number) => ({
    shown: { type: 'text' as const, value },
    place,
  });
  const question: Of<'order'> = {
    kind: 'order',
    say: '',
    things: [text('9', 2), text('3', 0), text('5', 1)],
  };
  render(<Order question={question} {...on} />);
  await touch('5');
  await touch('3');
  await touch('5');
  await touch('9');
  expect(told()).toEqual([2, 1, 1]);
});

it('burbujas: solo se revientan las que van', async () => {
  const question: Of<'pop'> = {
    kind: 'pop',
    say: '',
    bubbles: [
      { text: '1+4', right: true },
      { text: '3+3', right: false },
      { text: '2+3', right: true },
    ],
  };
  render(<Pop question={question} {...on} />);
  await touch('3+3');
  await touch('1+4');
  await touch('2+3');
  expect(told()).toEqual([1, 1, 1]);
  expect(screen.getByRole('button', { name: '3+3' })).toBeInTheDocument();
});

it('armar la palabra: una sílaba tras otra', async () => {
  const question: Of<'build'> = {
    kind: 'build',
    say: '',
    drawing: 'cat',
    syllables: ['ga', 'to'],
    pieces: ['me', 'to', 'ga'],
  };
  render(<Build question={question} {...on} />);
  await touch('TO');
  await touch('GA');
  await touch('TO');
  expect(told()).toEqual([1, 1, 1]);
});
