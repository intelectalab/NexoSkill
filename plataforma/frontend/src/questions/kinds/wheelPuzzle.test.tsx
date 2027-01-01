import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ComponentType, useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

import { kinds } from './index';

afterEach(cleanup);
type Props = Record<string, unknown>;

/** La partida con su tablero, que cambia cuando la prueba lo dice. */
function playing(code: string, prompt: Props, first: Props) {
  const onMove = vi.fn();
  const Play = kinds[code]?.Play as unknown as ComponentType<Props>;
  const view = render(<Play prompt={prompt} board={first} onMove={onMove} closed={false} />);
  return {
    onMove,
    show: (board: Props, closed = false) =>
      view.rerender(<Play prompt={prompt} board={board} onMove={onMove} closed={closed} />),
  };
}
const letters = (...states: string[]) =>
  states.map((state, i) => ({ letter: 'ABCÑ'[i] ?? '', state }));
const wheel = (more: Props = {}): Props => ({
  turn: 1,
  letters: letters('now', 'left', 'left'),
  waits: false,
  clue: { letter: 'A', has: false, text: 'Se bebe' },
  hits: 0,
  misses: 0,
  pending: 3,
  last: null,
  left: null,
  ...more,
});

it('ruleta: se responde con Enter o se pasa, y se sigue escribiendo en el mismo lugar', async () => {
  const user = userEvent.setup();
  const { onMove, show } = playing('word_wheel', { total: 3, seconds: null }, wheel());
  const rosco = screen.getByRole('list', { name: 'Letras' });
  expect(
    within(rosco)
      .getAllByRole('listitem')
      .map((x) => x.textContent),
  ).toEqual(['A: la que toca', 'B: falta', 'C: falta']);
  const field = screen.getByLabelText('Tu respuesta');
  await user.type(field, 'agua{Enter}');
  expect(onMove).toHaveBeenLastCalledWith({ say: 'agua' });
  show(
    wheel({
      turn: 2,
      letters: letters('right', 'now', 'left'),
      clue: { letter: 'B', has: true, text: 'Con ella hablas' },
      hits: 1,
      pending: 2,
      last: { letter: 'A', word: 'agua', right: true },
    }),
  );
  expect(screen.getByLabelText('Tu respuesta')).toHaveFocus();
  expect(screen.getByLabelText('Tu respuesta')).toHaveValue('');
  expect(screen.getByRole('status')).toHaveTextContent('¡Bien! agua');
  expect(screen.getAllByText(/^Contiene la B/).length).toBeGreaterThan(0);
  await user.click(screen.getByRole('button', { name: 'Escribir ñ' }));
  expect(screen.getByLabelText('Tu respuesta')).toHaveValue('ñ');
  await user.click(screen.getByRole('button', { name: 'Pasapalabra' }));
  expect(onMove).toHaveBeenLastCalledWith({ pass: true });
});

it('ruleta: con tiempo espera a que empiece, y al terminar dice aciertos, fallos y pendientes', async () => {
  const { onMove, show } = playing(
    'word_wheel',
    { total: 3, seconds: 180 },
    wheel({ waits: true, clue: null, letters: letters('left', 'left', 'left') }),
  );
  expect(screen.getByText(/3 letras en 3 minutos/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Empezar' }));
  expect(onMove).toHaveBeenLastCalledWith({ start: true });
  show(wheel({ turn: 2, left: 65000 }));
  expect(screen.getByRole('timer')).toHaveTextContent('1:05');
  show(wheel({ turn: 5, clue: null, hits: 1, misses: 1, pending: 1 }), true);
  expect(screen.queryByLabelText('Tu respuesta')).toBeNull();
  for (const name of ['Aciertos', 'Fallos', 'Pendientes'])
    expect(screen.getByText(name).closest('div')).toHaveTextContent('1');
});

it('ruleta: al escribir la palabra se elige por qué letra va, sin escribirla', async () => {
  const user = userEvent.setup();
  const Form = kinds.word_wheel?.Form as unknown as ComponentType<Props>;
  let now: Props = {};
  function Live() {
    const [value, setValue] = useState(kinds.word_wheel?.empty as Props);
    now = value;
    return <Form value={value} onChange={setValue} errors={{}} />;
  }
  render(<Live />);
  await user.type(screen.getByLabelText('Palabra 1'), 'cigüeña');
  const how = screen.getByLabelText('Cómo se juega 1');
  expect(
    within(how)
      .getAllByRole('option')
      .map((x) => x.textContent),
  ).toEqual(['Empieza por la C', ...['I', 'G', 'U', 'E', 'Ñ', 'A'].map((x) => `Contiene la ${x}`)]);
  await user.selectOptions(how, 'Contiene la Ñ');
  expect((now.words as Props[])[0]).toMatchObject({ word: 'cigüeña', has: 'Ñ' });
  // Si la palabra ya no la tiene, vuelve a su primera letra
  await user.clear(screen.getByLabelText('Palabra 1'));
  await user.type(screen.getByLabelText('Palabra 1'), 'casa');
  expect((now.words as Props[])[0]).toMatchObject({ word: 'casa', has: '' });
  await user.selectOptions(screen.getByLabelText('Tiempo total'), 'Sin tiempo');
  expect(now.seconds).toBeNull();
});

const image = { id: 'i', ratio: 1.5, url: '/mapa', alt: 'Un mapa', author: 'Rosa', license: 'OWN' };
const pieces = (...placed: number[]) =>
  [4, 0, 8, 2, 6, 1, 3, 5, 7].map((home, i) => ({
    row: Math.floor(home / 3),
    col: home % 3,
    placed: placed.includes(i),
  }));
const table = (more: Props = {}): Props => ({
  turn: 0,
  waits: false,
  placed: 0,
  misses: 0,
  last: null,
  left: null,
  pieces: pieces(),
  ...more,
});

it('rompecabezas: se toca la pieza y después la casilla, y la que no va se dice', async () => {
  const user = userEvent.setup();
  const { onMove, show } = playing(
    'puzzle',
    { image, size: 3, show: false, seconds: null },
    table(),
  );
  // Sin ayuda, la imagen completa no se ofrece ni se nombra
  expect(screen.queryByRole('button', { name: 'Ver la imagen completa' })).toBeNull();
  expect(screen.queryByRole('img', { name: 'Un mapa' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Pieza 1' }));
  expect(screen.getByRole('button', { name: 'Pieza 1' })).toHaveAttribute('aria-pressed', 'true');
  await user.click(screen.getByRole('button', { name: 'Fila 1, columna 1: vacía' }));
  expect(onMove).toHaveBeenLastCalledWith({ piece: 0, slot: 0 });
  show(table({ turn: 1, misses: 1, last: { piece: 0, slot: 0, right: false } }));
  expect(screen.getByRole('status')).toHaveTextContent('Esa pieza no va ahí');
  show(table({ turn: 2, placed: 1, pieces: pieces(0), last: { piece: 0, slot: 4, right: true } }));
  expect(screen.queryByRole('button', { name: 'Pieza 1' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Fila 2, columna 2: lista' })).toBeInTheDocument();
  // El foco sigue en la siguiente pieza
  expect(screen.getByRole('button', { name: 'Pieza 2' })).toHaveFocus();
});

it('rompecabezas: con el teclado se recorre el tablero con las flechas, y con ayuda se ve la imagen', async () => {
  const user = userEvent.setup();
  const { onMove } = playing('puzzle', { image, size: 3, show: true, seconds: null }, table());
  screen.getByRole('button', { name: 'Pieza 3' }).focus();
  await user.keyboard('{Enter}');
  screen.getByRole('button', { name: 'Fila 1, columna 1: vacía' }).focus();
  await user.keyboard('{ArrowRight}{ArrowDown}{Enter}');
  expect(onMove).toHaveBeenLastCalledWith({ piece: 2, slot: 4 });
  await user.click(screen.getByRole('button', { name: 'Ver la imagen completa' }));
  expect(screen.getByRole('img', { name: 'Un mapa' })).toBeInTheDocument();
});
