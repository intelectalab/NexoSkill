import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { HostedGame, PlayerGame } from './api';
import { HostGame } from './HostGame';
import { CodeButton, LiveNow } from './LiveNow';
import { PlayGame } from './PlayGame';
import { StartButton } from './StartGame';

const json = (body: unknown, status = 200) =>
  new Response(status === 204 ? null : JSON.stringify(body), { status });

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
const common = {
  id: 'g',
  course_id: 'c',
  title: 'Capitales',
  style: 'INTENSE',
  level: null,
  version: 1,
  position: 0,
  total: 2,
  players: 2,
  seconds: 20,
  opens: null,
  closes: null,
  question: null,
  top: [],
  live: null,
};
const asked = () => ({
  phase: 'QUESTION' as const,
  version: 2,
  position: 1,
  question,
  now: Date.now(),
  opens: Date.now() - 1000,
  closes: Date.now() + 19_000,
});
const player = (over: Partial<PlayerGame> = {}) => ({
  data: {
    ...common,
    phase: 'LOBBY',
    now: Date.now(),
    me: { points: 0, place: null, answered: false, response: null },
    result: null,
    ...over,
  },
});
const hosted = (over: Partial<HostedGame> = {}) => ({
  data: {
    ...common,
    phase: 'LOBBY',
    now: Date.now(),
    code: '123456',
    names: ['Ana P.', 'Beto R.'],
    answered: 0,
    solution: null,
    counts: null,
    ...over,
  },
});
const solved = {
  state: 'CORRECT' as const,
  fraction: 1,
  feedback: [],
  solution: { selected: 'b' },
  explanation: 'Lima es la capital.',
};
const top = [
  { place: 1, name: 'Beto R.', points: 950, me: false },
  { place: 2, name: 'Ana P.', points: 800, me: true },
];

let routes: Record<string, () => Response>;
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
    calls.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : null });
    const route = routes[key];
    return route ? Promise.resolve(route()) : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const count = (key: string) => calls.filter((c) => c.key === key).length;

it('el alumno toca una opción y con eso responde; no sabe si acertó hasta que cierra', async () => {
  let now = player(asked());
  routes = {
    'POST /live-games/g/players': () => json(now),
    'GET /live-games/g': () => json(now),
    'POST /live-games/g/answers': () => {
      now = player({
        ...asked(),
        me: { points: 0, place: null, answered: true, response: { selected: 'b' } },
      });
      return json(null, 204);
    },
  };
  render(<PlayGame course="c" id="g" />);
  await userEvent.click(await screen.findByRole('button', { name: /Lima/ }));
  expect(await screen.findByText('Respuesta enviada')).toBeInTheDocument();
  expect(calls.find((c) => c.key === 'POST /live-games/g/answers')?.body).toEqual({
    question: 'p1',
    response: { selected: 'b' },
  });
  expect(screen.queryByText(/puntos/)).toBeNull();

  now = player({
    phase: 'RESULT',
    version: 3,
    position: 1,
    question,
    top,
    me: { points: 800, place: 2, answered: true, response: { selected: 'b' } },
    result: { ...solved, won: 800 },
  });
  // Volver a la pantalla la pone al día
  act(() => void document.dispatchEvent(new Event('visibilitychange')));
  expect(await screen.findByText('+800 puntos')).toBeInTheDocument();
  expect(screen.getByText('Llevas 800 puntos · 2.º puesto')).toBeInTheDocument();
  expect(screen.getByText('Lima es la capital.')).toBeInTheDocument();
  expect(screen.getByText('Beto R.')).toBeInTheDocument();
});

it('antes de abrir hay cuenta regresiva, sin la pregunta; y quien recarga sigue como estaba', async () => {
  routes = {
    'POST /live-games/g/players': () =>
      json(player({ ...asked(), opens: Date.now() + 2500, closes: Date.now() + 22_500 })),
  };
  render(<PlayGame course="c" id="g" />);
  expect(await screen.findByText('¡Prepárense!')).toBeInTheDocument();
  expect(screen.queryByText('Lima')).toBeNull();
  cleanup();

  routes['POST /live-games/g/players'] = () =>
    json(player({ ...asked(), me: { points: 500, place: 1, answered: true, response: {} } }));
  render(<PlayGame course="c" id="g" />);
  expect(await screen.findByText('Respuesta enviada')).toBeInTheDocument();
  expect(screen.queryByRole('button')).toBeNull();
});

it('sin canal en vivo la pantalla pregunta sola, y una respuesta vieja no la devuelve atrás', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  let now = player({ version: 4 });
  routes = {
    'POST /live-games/g/players': () => json(now),
    'GET /live-games/g': () => json(now),
  };
  render(<PlayGame course="c" id="g" />);
  await screen.findByText('¡Ya estás adentro!');
  now = player({ ...asked(), version: 5 });
  await act(() => vi.advanceTimersByTimeAsync(2600));
  expect(await screen.findByText('Lima')).toBeInTheDocument();
  now = player({ version: 4 });
  await act(() => vi.advanceTimersByTimeAsync(2600));
  expect(screen.getByText('Lima')).toBeInTheDocument();
  expect(count('GET /live-games/g')).toBeGreaterThan(1);
});

it('con canal pide permiso, se suscribe y se pone al día con cada aviso', async () => {
  const sockets: Fake[] = [];
  class Fake {
    readyState = 1;
    sent: string[] = [];
    onmessage: ((e: { data: string }) => void) | null = null;
    onclose: (() => void) | null = null;
    constructor(readonly url: string) {
      sockets.push(this);
    }
    send(text: string) {
      this.sent.push(text);
    }
    close() {
      this.readyState = 3;
    }
    say(event: string, data: unknown = {}) {
      this.onmessage?.({ data: JSON.stringify({ event, data: JSON.stringify(data) }) });
    }
  }
  vi.stubGlobal('WebSocket', Fake);
  let now = player({ live: { key: 'k', channel: 'private-partida.t.g' } });
  routes = {
    'POST /live-games/g/players': () => json(now),
    'GET /live-games/g': () => json(now),
    'GET /live-games/g/channel?socket_id=1.2': () => json({ data: { auth: 'k:firma' } }),
  };
  render(<PlayGame course="c" id="g" />);
  await waitFor(() => expect(sockets).toHaveLength(1));
  const [socket] = sockets as [Fake];
  expect(socket.url).toContain('/tiempo-real/app/k?protocol=7');
  act(() => socket.say('pusher:connection_established', { socket_id: '1.2' }));
  await waitFor(() => expect(socket.sent).toHaveLength(1));
  expect(JSON.parse(socket.sent[0] ?? '')).toEqual({
    event: 'pusher:subscribe',
    data: { channel: 'private-partida.t.g', auth: 'k:firma' },
  });
  act(() => socket.say('pusher_internal:subscription_succeeded'));
  now = player({ ...asked(), live: { key: 'k', channel: 'private-partida.t.g' } });
  act(() => socket.say('moved', { v: 2 }));
  expect(await screen.findByText('Lima')).toBeInTheDocument();
  expect(sockets).toHaveLength(1);
});

it('el docente empieza, cierra y ve cuál era con cuántos la eligieron; el proyector no lleva botones', async () => {
  let now = hosted();
  routes = {
    'GET /live-games/g/host': () => json(now),
    'POST /live-games/g/next': () => json((now = hosted({ ...asked(), answered: 1 }))),
    'POST /live-games/g/close': () =>
      json(
        (now = hosted({
          phase: 'RESULT',
          version: 3,
          position: 1,
          question,
          top,
          solution: solved,
          counts: { b: 1, a: 1 },
        })),
      ),
  };
  render(<HostGame course="c" id="g" />);
  expect(await screen.findByText('123 456')).toBeInTheDocument();
  expect(screen.getByText('Ana P.')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Abrir para proyectar' })).toHaveAttribute(
    'href',
    '/cursos/c/en-vivo/g/pantalla',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Empezar' }));
  expect(await screen.findByText('Respondieron 1 de 2')).toBeInTheDocument();
  expect(calls.find((c) => c.key.endsWith('/next'))?.body).toEqual({ from: 0 });
  expect(screen.queryByLabelText('Correcta')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Cerrar ahora' }));
  expect(await screen.findByLabelText('Correcta')).toBeInTheDocument();
  expect(screen.getAllByText('1 la eligió')).toHaveLength(2);
  expect(screen.getByRole('button', { name: 'Siguiente pregunta' })).toBeInTheDocument();
  cleanup();

  render(<HostGame course="c" id="g" screen />);
  expect(await screen.findByLabelText('Correcta')).toBeInTheDocument();
  expect(screen.queryByRole('button')).toBeNull();
});

it('sin nadie en la sala no se empieza, y al final hay podio', async () => {
  routes = { 'GET /live-games/g/host': () => json(hosted({ players: 0, names: [] })) };
  render(<HostGame course="c" id="g" />);
  expect(await screen.findByRole('button', { name: 'Empezar' })).toBeDisabled();
  expect(screen.getByText('Espera a que entre alguien.')).toBeInTheDocument();
  cleanup();
  routes = { 'GET /live-games/g/host': () => json(hosted({ phase: 'FINISHED', top })) };
  render(<HostGame course="c" id="g" />);
  expect(await screen.findByLabelText('1.º puesto')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Volver al curso' })).toBeInTheDocument();
});

it('el docente la abre eligiendo de dónde salen las preguntas', async () => {
  routes = {
    'GET /courses/c/live-games': () =>
      json({
        data: {
          open: [],
          quizzes: [{ id: 'q1', title: 'Repaso', questions: 2, all: 3 }],
          topics: [{ id: 't1', path: 'Capitales', questions: 8 }],
        },
      }),
    'POST /courses/c/live-games': () => json({ data: { id: 'g' } }, 201),
  };
  render(<StartButton course="c" />);
  await userEvent.click(screen.getByRole('button', { name: 'Partida en vivo' }));
  const topic = await screen.findByLabelText('Capitales (8 preguntas)');
  await userEvent.click(topic);
  expect(screen.getByLabelText('Cuántas preguntas')).toBeInTheDocument();
  await userEvent.click(topic);
  await userEvent.click(screen.getByLabelText('Repaso (2 preguntas)'));
  // Un cuestionario solo va entero
  expect(screen.queryByLabelText('Cuántas preguntas')).toBeNull();
  expect(screen.getByText(/Entran 2 de 3 preguntas/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Abrir la partida' }));
  await waitFor(() => expect(location.pathname).toBe('/cursos/c/en-vivo/g'));
  expect(calls.at(-1)?.body).toEqual({
    quizzes: ['q1'],
    topics: [],
    count: 10,
    seconds: 20,
    style: 'INTENSE',
  });
});

it('el alumno entra desde el aviso de su curso o con el código', async () => {
  const game = { id: 'g', title: 'Capitales', code: '123456', players: 1 };
  routes = {
    'GET /live-games': () =>
      json({
        data: [
          { ...game, course_id: 'c' },
          { ...game, id: 'otra', course_id: 'd', title: 'Ríos' },
        ],
      }),
    'POST /live-games/code': () => json({ data: { id: 'g', course_id: 'c' } }),
  };
  render(<LiveNow course="c" />);
  expect(await screen.findByRole('link', { name: 'Entrar: Capitales' })).toHaveAttribute(
    'href',
    '/cursos/c/en-vivo/g',
  );
  expect(screen.queryByText('Ríos')).toBeNull();
  cleanup();

  render(<CodeButton />);
  await userEvent.click(screen.getByRole('button', { name: 'Partida en vivo' }));
  await userEvent.type(screen.getByLabelText('Código de la partida'), '123 456');
  await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
  await waitFor(() => expect(location.pathname).toBe('/cursos/c/en-vivo/g'));
  expect(calls.at(-1)?.body).toEqual({ code: '123456' });
});
