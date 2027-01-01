import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { AnySettings, SharedSettings } from '../participation/api';
import { SharedFields, startShared, toSend } from '../participation/SharedFields';
import type { GameItemState, Run } from './api';
import { GameItem } from './GameItem';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let routes: Record<string, (body: unknown) => Response>;
const calls: { key: string; body: unknown }[] = [];
beforeEach(() => {
  calls.length = 0;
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

const question = {
  id: 'p1',
  kind: 'single',
  prompt: {
    stem: '¿Capital del Perú?',
    options: [
      { id: 'a', text: 'Cusco' },
      { id: 'b', text: 'Lima' },
    ],
  },
};
const run = (over: Partial<Run> = {}): Run => ({
  phase: 'QUESTION',
  position: 1,
  total: 2,
  seconds: 20,
  now: Date.now(),
  opens: Date.now() - 1000,
  closes: Date.now() + 19_000,
  question,
  points: 0,
  hits: 0,
  streak: 0,
  result: null,
  ...over,
});
const state = (over: Partial<GameItemState> = {}): GameItemState => ({
  staff: false,
  mode: 'SCHEDULED',
  text: '',
  closed: false,
  games: [],
  done: false,
  seconds: 20,
  total: 2,
  closes_at: '2027-03-09T10:00:00Z',
  players: 0,
  top: [],
  run: null,
  place: null,
  review: null,
  ...over,
});

it('el alumno la juega solo: sabe si acertó, no cuál era, y al terminar ve el podio', async () => {
  let now = state();
  const gone = { opens: null, closes: null, phase: 'RESULT' as const };
  routes = {
    'GET /courses/c/game/i': () => json({ data: now }),
    'POST /courses/c/game/i/run': () => json({ data: run() }),
    'POST /courses/c/game/i/run/answers': () =>
      json({ data: run({ ...gone, result: { state: 'WRONG', won: 0 } }) }),
    'POST /courses/c/game/i/run/next': () => {
      const over = run({
        phase: 'FINISHED',
        question: null,
        opens: null,
        closes: null,
        position: 2,
        points: 900,
        hits: 1,
      });
      now = state({
        run: over,
        done: true,
        players: 2,
        place: 2,
        top: [
          { place: 1, name: 'Beto R.', points: 950, me: false },
          { place: 2, name: 'Ana P.', points: 900, me: true },
        ],
      });
      return json({ data: over });
    },
  };
  render(<GameItem courseId="c" itemId="i" />);
  expect(await screen.findByText(/2 preguntas, 20 segundos cada una/)).toBeInTheDocument();
  expect(screen.getByText(/Se juega una sola vez/)).toBeInTheDocument();
  expect(screen.getByText('Todavía nadie la termina.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Empezar' }));
  await userEvent.click(await screen.findByRole('button', { name: /Cusco/ }));
  expect(sent('POST /courses/c/game/i/run/answers')).toEqual({
    question: 'p1',
    response: { selected: 'a' },
  });
  expect(await screen.findByText('No era esa')).toBeInTheDocument();
  expect(screen.queryByText('Lima')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Siguiente pregunta' }));
  expect(await screen.findByText('Terminaste la partida')).toBeInTheDocument();
  expect(await screen.findByText(/Acertaste 1 de 2 · 2.º puesto/)).toBeInTheDocument();
  expect(screen.getByText('Beto R.')).toBeInTheDocument();
  expect(screen.getByText(/se ven aquí cuando la partida cierra/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Empezar' })).toBeNull();
});

it('durante la cuenta la pregunta no llega; se pide al abrirse, y se insiste si falta un instante', async () => {
  let asked = 0;
  const wait = () => run({ question: null, opens: Date.now() + 150, closes: Date.now() + 20_150 });
  routes = {
    'GET /courses/c/game/i': () => json({ data: state() }),
    'POST /courses/c/game/i/run': () => json({ data: ++asked < 3 ? wait() : run() }),
  };
  render(<GameItem courseId="c" itemId="i" />);
  await userEvent.click(await screen.findByRole('button', { name: 'Empezar' }));
  expect(await screen.findByText('¡Prepárate!')).toBeInTheDocument();
  expect(screen.queryByText('¿Capital del Perú?')).toBeNull();
  expect(await screen.findByText('¿Capital del Perú?', {}, { timeout: 3000 })).toBeInTheDocument();
  expect(asked).toBe(3);
});

it('al recargar sigue donde iba, y si se acaba el tiempo el servidor dice en qué quedó', async () => {
  routes = {
    'GET /courses/c/game/i': () =>
      json({ data: state({ run: run({ position: 2, streak: 3, closes: Date.now() + 200 }) }) }),
    'POST /courses/c/game/i/run': () =>
      json({ data: run({ position: 2, phase: 'RESULT', opens: null, closes: null }) }),
  };
  render(<GameItem courseId="c" itemId="i" />);
  expect(await screen.findByText('3 seguidas')).toBeInTheDocument();
  expect(await screen.findByText('Se acabó el tiempo', {}, { timeout: 3000 })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Ver el podio' })).toBeEnabled();
});

it('cuando cierra se ven las correctas, y al docente se le dice cómo le fue a cada uno', async () => {
  const over = run({ phase: 'FINISHED', question: null, points: 900, hits: 1 });
  const result = {
    state: 'WRONG' as const,
    fraction: 0,
    feedback: [],
    solution: { selected: 'b' },
    explanation: '',
  };
  routes = {
    'GET /courses/c/game/i': () =>
      json({
        data: state({
          closed: true,
          done: true,
          run: over,
          players: 1,
          review: [{ ...question, answered: true, result }],
        }),
      }),
  };
  render(<GameItem courseId="c" itemId="i" />);
  expect(await screen.findByText('Las respuestas correctas')).toBeInTheDocument();
  expect(screen.getByText(/Lima/)).toBeInTheDocument();
  cleanup();

  routes['GET /courses/c/game/i'] = () =>
    json({
      data: state({
        staff: true,
        players: 1,
        people: [
          { id: 'b', name: 'Beto R.', state: 'LEFT', points: 0, hits: 0, total: 2 },
          { id: 'a', name: 'Ana P.', state: 'PLAYED', points: 900, hits: 1, total: 2 },
        ],
      }),
    });
  render(<GameItem courseId="c" itemId="i" />);
  expect(await screen.findByText('900 puntos · 1 de 2 correctas')).toBeInTheDocument();
  expect(screen.getByText('Entró y no respondió')).toBeInTheDocument();
  // Nada que abrir ni proyectar
  expect(screen.queryByRole('button', { name: 'Abrir la partida' })).toBeNull();
  expect(screen.getAllByRole('button', { name: /Marcar como hecha/ })).toHaveLength(1);
});

it('al crearla se elige en clase o programada, y en la programada las preguntas', async () => {
  routes = {
    'GET /courses/c/live-games': () =>
      json({
        data: {
          open: [],
          quizzes: [],
          topics: [{ id: 't1', path: 'Historia', questions: 8 }],
        },
      }),
  };
  let last: AnySettings = startShared('GAME', null);
  function Form() {
    const [value, setValue] = useState(last);
    return (
      <SharedFields
        type="GAME"
        courseId="c"
        kinder={false}
        value={value}
        onChange={(next) => setValue((last = next))}
        errors={{}}
      />
    );
  }
  render(<Form />);
  expect(screen.getByRole('radio', { name: /En clase/ })).toBeChecked();
  expect(toSend('GAME', last)).toEqual({ text: '', mode: 'CLASS' });
  await userEvent.click(screen.getByRole('radio', { name: /Programada/ }));
  await userEvent.click(await screen.findByLabelText('Historia (8 preguntas)'));
  expect(screen.getByText('Entran 8 preguntas.')).toBeInTheDocument();
  expect(toSend('GAME', last)).toEqual({
    text: '',
    mode: 'SCHEDULED',
    seconds: 20,
    questions: [],
    add: { quizzes: [], topics: ['t1'], count: 10 },
  });
  cleanup();

  // Al volver a abrirla se ven las elegidas, y se quita una
  const saved: SharedSettings['GAME'] = {
    text: '',
    mode: 'SCHEDULED',
    seconds: 30,
    questions: ['1', '2'].map((id) => ({ id, kind: 'single', stem: `Pregunta ${id}` })),
  };
  last = saved;
  render(<Form />);
  const list = within(await screen.findByRole('list'));
  expect(list.getAllByRole('listitem')).toHaveLength(2);
  await userEvent.click(screen.getByRole('button', { name: 'Quitar: Pregunta 1' }));
  expect(toSend('GAME', last)).toEqual({
    text: '',
    mode: 'SCHEDULED',
    seconds: 30,
    questions: ['2'],
  });
  await waitFor(() => expect(screen.getByText('Agregar más preguntas')).toBeInTheDocument());
});
