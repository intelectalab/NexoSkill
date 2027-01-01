import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within as inside,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { WallState } from '../participation/api';
import { Wall } from '../participation/Wall';
import { Permissions } from '../permissions';
import { starters } from '../courses/form/starters';
import { startValues } from '../courses/form/values';
import type { SharedSettings } from '../participation/api';
import type { GameItemState } from './api';
import { GameItem } from './GameItem';
import { StartButton } from './StartGame';

const json = (body: unknown, status = 200) =>
  new Response(status === 204 ? null : JSON.stringify(body), { status });

let routes: Record<string, (body: unknown) => Response>;
const calls: { key: string; body: unknown }[] = [];
beforeEach(() => {
  calls.length = 0;
  history.replaceState(null, '', '/');
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '')}`;
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    calls.push({ key, body });
    const route = routes[key];
    return route
      ? Promise.resolve(route(body))
      : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const sent = (key: string) => calls.find((c) => c.key === key)?.body;

const sources = {
  open: [],
  quizzes: [{ id: 'q1', title: 'Repaso', questions: 2, all: 3 }],
  topics: [
    { id: 't1', path: 'Historia', questions: 8 },
    { id: 't2', path: 'Historia › Perú', questions: 5 },
    { id: 't3', path: 'Ríos', questions: 1 },
  ],
};

it('se eligen varias fuentes y el conteo las suma, sin contar dos veces una categoría de adentro', async () => {
  routes = {
    'GET /courses/c/live-games': () => json({ data: sources }),
    'POST /courses/c/live-games': () => json({ data: { id: 'g' } }, 201),
  };
  render(<StartButton course="c" />);
  await userEvent.click(screen.getByRole('button', { name: 'Partida en vivo' }));
  await userEvent.click(await screen.findByLabelText('Historia (8 preguntas)'));
  expect(screen.getByText('Entran 8 preguntas.')).toBeInTheDocument();
  await userEvent.click(screen.getByLabelText('Historia › Perú (5 preguntas)'));
  await userEvent.click(screen.getByLabelText('Ríos (1 pregunta)'));
  expect(screen.getByText('Entran 9 preguntas.')).toBeInTheDocument();
  await userEvent.click(screen.getByLabelText('Repaso (2 preguntas)'));
  expect(screen.getByText('Entran 10 de 12 preguntas.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Abrir la partida' }));
  await waitFor(() => expect(location.pathname).toBe('/cursos/c/en-vivo/g'));
  expect(sent('POST /courses/c/live-games')).toEqual({
    quizzes: ['q1'],
    topics: ['t1', 't2', 't3'],
    count: 10,
    seconds: 20,
    style: 'INTENSE',
  });
});

it('sin preguntas en el banco se escriben ahí mismo sin ningún símbolo, y las ya escritas se pegan debajo', async () => {
  routes = {
    'GET /courses/c/live-games': () => json({ data: { open: [], quizzes: [], topics: [] } }),
    'POST /courses/c/live-games/written/check': (body) => {
      const asked = body as { cards: unknown[]; written?: string };
      return json({
        data: {
          ready: asked.cards.length + (asked.written ? 1 : 0),
          problems: asked.written
            ? [{ line: 4, name: '2 + 2', message: 'Este tipo no se puede jugar en vivo.' }]
            : [],
        },
      });
    },
    'POST /courses/c/live-games/written': () => json({ data: { id: 'g' } }, 201),
  };
  render(<StartButton course="c" item="i" />);
  await userEvent.click(screen.getByRole('button', { name: 'Abrir la partida' }));
  await userEvent.type(await screen.findByLabelText('Escribe la pregunta'), '¿Capital del Perú?');
  const dialog = inside(screen.getByRole('dialog'));
  expect(dialog.getByRole('button', { name: 'Abrir la partida' })).toBeDisabled();
  await userEvent.type(screen.getByLabelText('Opción A'), 'Cusco');
  await userEvent.type(screen.getByLabelText('Opción B'), 'Lima');
  expect(screen.getByText('Falta marcar la correcta.')).toBeInTheDocument();
  await userEvent.click(screen.getByLabelText('La opción B es correcta'));
  // Verdadero o falso: las opciones ya están
  await userEvent.click(screen.getByRole('button', { name: '+ Agregar otra pregunta' }));
  const second = inside(screen.getByRole('group', { name: 'Pregunta 2' }));
  await userEvent.click(second.getByRole('button', { name: 'Verdadero o falso' }));
  await userEvent.type(second.getByLabelText('Escribe la frase'), 'El sol es una estrella');
  await userEvent.click(second.getByLabelText('Verdadero'));
  expect(second.queryByLabelText('Opción A')).toBeNull();
  // Lo de pegar sigue, plegado
  const fold = screen.getByText('¿Ya las tienes escritas? Pégalas aquí');
  expect(fold.closest('details')).not.toHaveAttribute('open');
  await userEvent.click(fold);
  await userEvent.click(screen.getByLabelText('Tus preguntas ya escritas'));
  await userEvent.paste('Uno\n* Sí\n- No');
  expect(await screen.findByText(/Este tipo no se puede jugar en vivo/)).toBeInTheDocument();
  expect(screen.getByText('Entran 3 de 4 preguntas.')).toBeInTheDocument();
  await userEvent.click(dialog.getByRole('button', { name: 'Abrir la partida' }));
  await waitFor(() => expect(location.pathname).toBe('/cursos/c/en-vivo/g'));
  expect(sent('POST /courses/c/live-games/written')).toMatchObject({
    written: 'Uno\n* Sí\n- No',
    item: 'i',
    cards: [
      {
        kind: 'single',
        stem: '¿Capital del Perú?',
        options: [
          { text: 'Cusco', right: false },
          { text: 'Lima', right: true },
          { text: '', right: false },
          { text: '', right: false },
        ],
      },
      { kind: 'tf', stem: 'El sol es una estrella', value: true },
    ],
  });
}, 20_000);

it('quien no puede cambiar el banco no ve dónde escribirlas', async () => {
  routes = { 'GET /courses/c/live-games': () => json({ data: sources }) };
  render(
    <Permissions value={['attendance.take']}>
      <StartButton course="c" />
    </Permissions>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Partida en vivo' }));
  await screen.findByLabelText('Ríos (1 pregunta)');
  expect(screen.queryByLabelText('Escribirlas aquí')).toBeNull();
});

const state = (over: Partial<GameItemState>): GameItemState => ({
  staff: false,
  text: 'Trae tu teléfono',
  closed: false,
  games: [],
  ...over,
});

it('el alumno espera, entra cuando la abren y después la ve hecha', async () => {
  let now = state({ done: false });
  routes = { 'GET /courses/c/game/i': () => json({ data: now }) };
  render(<GameItem courseId="c" itemId="i" />);
  expect(await screen.findByText(/todavía no abre la partida/)).toBeInTheDocument();
  now = state({ done: false, games: [{ id: 'g', title: 'Repaso', players: 1 }] });
  fireEvent(document, new Event('visibilitychange'));
  expect(await screen.findByRole('link', { name: 'Entrar a la partida' })).toHaveAttribute(
    'href',
    '/cursos/c/en-vivo/g',
  );
  now = state({ done: true });
  fireEvent(document, new Event('visibilitychange'));
  expect(await screen.findByText(/Ya participaste/)).toBeInTheDocument();
  expect(screen.queryByRole('button')).toBeNull();
});

it('el docente se la marca a quien faltó', async () => {
  const beto = (as: 'MARKED' | 'MISSING') =>
    state({
      staff: true,
      people: [
        { id: 'b', name: 'Beto R.', state: as },
        { id: 'a', name: 'Ana P.', state: 'PLAYED' },
      ],
    });
  let now = beto('MISSING');
  routes = {
    'GET /courses/c/game/i': () => json({ data: now }),
    'POST /courses/c/game/i/done': () => json({ data: (now = beto('MARKED')) }),
  };
  render(<GameItem courseId="c" itemId="i" />);
  await userEvent.click(await screen.findByRole('button', { name: /Marcar como hecha/ }));
  expect(await screen.findByText('Marcada por el docente')).toBeInTheDocument();
  expect(sent('POST /courses/c/game/i/done')).toEqual({ students: ['b'] });
  expect(screen.queryByRole('button', { name: /Marcar como hecha/ })).toBeNull();
});

const wall = (over: Partial<WallState> = {}): WallState => ({
  text: '',
  review: false,
  open: true,
  staff: false,
  more: false,
  can_move: 'OWN',
  columns: [
    { id: 'x', label: 'Ideas' },
    { id: 'y', label: 'Listo' },
  ],
  posts: (['a', 'b'] as const).map((id) => ({
    id,
    body: `Idea ${id}`,
    author: { name: id, staff: false, me: id === 'a' },
    at: '2026-12-30T10:00:00Z',
    pending: false,
    files: [],
    likes: 0,
    liked: false,
    can_delete: false,
    column: 'x',
  })),
  ...over,
});

it('en el muro se mueve con el menú, también con el teclado, y solo lo que puede cada uno', async () => {
  routes = {
    'GET /courses/c/wall/i': () => json({ data: wall() }),
    'PUT /courses/c/wall/i/a/column': () => json(null, 204),
  };
  render(<Wall courseId="c" itemId="i" />);
  const menu = await screen.findByRole('button', { name: 'Mover a otra columna: Idea a' });
  expect(screen.queryByRole('button', { name: 'Mover a otra columna: Idea b' })).toBeNull();
  menu.focus();
  await userEvent.keyboard('{Enter}');
  await userEvent.keyboard('{Enter}');
  const done = await inside(screen.getByRole('region', { name: 'Listo' })).findByText('Idea a');
  expect(done).toBeInTheDocument();
  expect(sent('PUT /courses/c/wall/i/a/column')).toEqual({ column_id: 'y' });
  expect(screen.getByRole('button', { name: 'Mover a otra columna: Idea a' })).toHaveFocus();
  expect(screen.getByText('Listo: pasó a «Listo».')).toBeInTheDocument();
});

it('en el muro el docente arrastra cualquiera, y sin permiso no hay cómo', async () => {
  routes = {
    'GET /courses/c/wall/i': () => json({ data: wall({ can_move: 'ALL', staff: true }) }),
    'PUT /courses/c/wall/i/b/column': () => json(null, 204),
  };
  render(<Wall courseId="c" itemId="i" />);
  const card = (await screen.findByText('Idea b')).closest('li') as HTMLElement;
  const kept: Record<string, string> = {};
  const dataTransfer = {
    setData: (type: string, value: string) => (kept[type] = value),
    getData: (type: string) => kept[type] ?? '',
    get types() {
      return Object.keys(kept);
    },
  };
  fireEvent.dragStart(card, { dataTransfer });
  fireEvent.drop(screen.getByRole('region', { name: 'Listo' }), { dataTransfer });
  expect(
    await inside(screen.getByRole('region', { name: 'Listo' })).findByText('Idea b'),
  ).toBeInTheDocument();
  cleanup();

  routes['GET /courses/c/wall/i'] = () => json({ data: wall({ can_move: 'NONE' }) });
  render(<Wall courseId="c" itemId="i" />);
  expect((await screen.findByText('Idea a')).closest('li')).toHaveAttribute('draggable', 'false');
  expect(screen.queryByRole('button', { name: /Mover a/ })).toBeNull();
});

it('«Lluvia de ideas» no trae columnas; las etapas son del «Tablero del proyecto»', () => {
  const columns = Object.fromEntries(
    (starters.WALL ?? []).map((s) => [
      s.name,
      (s.values(startValues('WALL', 's', null)).shared as SharedSettings['WALL']).columns?.map(
        (c) => c.label,
      ),
    ]),
  );
  expect(columns).toEqual({
    'Galería de trabajos': [],
    'Lluvia de ideas': [],
    'Tablero del proyecto': ['Ideas', 'En marcha', 'Listo'],
    'Antes y después': ['Antes', 'Después'],
  });
});
