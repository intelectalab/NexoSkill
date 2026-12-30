import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Attempt, Challenge, Managed, MyRewards as Mine } from './api';
import { ChallengeRun } from './ChallengeRun';
import { Manage } from './Manage';
import { MyRewards } from './MyRewards';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const data = (value: unknown) => () => json({ data: value });
let routes: Record<string, () => Response>;
const calls: { key: string; body: unknown }[] = [];
const sent = (key: string) => calls.filter((c) => c.key === key).map((c) => c.body);
const button = (name: string | RegExp) => screen.getByRole('button', { name });

beforeEach(() => {
  calls.length = 0;
  history.replaceState(null, '', '/mi-ruta/retos');
  window.scrollTo = () => undefined;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '')}`;
    calls.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined });
    const route = routes[key];
    return route ? Promise.resolve(route()) : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const look = { name: 'Viajera', drawing: 'globe', color: 2 } as const;
const challenge = {
  id: 'r',
  title: 'Capitales',
  description: '',
  level: 2,
  topics: ['Geografía'],
  questions: 3,
  goal: 60,
  minutes: 5,
  points: 50,
  badge: { ...look, id: 'b' },
} as const;
const mine = (over: Partial<Mine> = {}): Mine => ({
  points: 60,
  challenges: [
    { ...challenge, topics: ['Geografía'], state: 'NEW', won: false, best: null, playable: true },
  ],
  badges: [
    {
      ...look,
      id: 'x',
      name: 'Constante',
      description: '',
      rule: 'LEVELS',
      goal: 5,
      course: null,
      value: 2,
      earned_at: null,
    },
    {
      ...look,
      id: 'y',
      name: 'Meta',
      description: '',
      rule: 'COURSES',
      goal: 1,
      course: 'Historia',
      value: 1,
      earned_at: '2026-12-20T15:00:00Z',
    },
  ],
  ...over,
});
const question = (id: string) => ({
  id,
  kind: 'short_text',
  prompt: { stem: `Pregunta ${id}`, max_length: 80 },
  response: null,
  result: null,
});
const attempt = (over: Partial<Attempt> = {}): Attempt => ({
  id: 'a',
  finished: false,
  reason: null,
  right: 0,
  total: 2,
  percent: null,
  seconds_left: null,
  questions: [question('1'), question('2')] as Attempt['questions'],
  won: false,
  prize: false,
  challenge: { id: 'r', title: 'Capitales', goal: 60, points: 50, playable: true, badge: look },
  ...over,
});
const managed = (over: Partial<Managed> = {}): Managed => ({
  admin: false,
  courses: { c: 'Historia' },
  topics: [{ id: 't', unit: 'U', title: 'Capitales', course: null, counts: { 1: 3, 2: 1 } }],
  challenges: [],
  badges: [],
  ...over,
});
const correct = (finished: boolean, prize = false) =>
  data({
    result: {
      state: 'CORRECT',
      fraction: 1,
      feedback: [],
      solution: { text: 'Lima' },
      explanation: 'x',
    },
    finished,
    prize,
  });

it('muestra los puntos y qué se gana, y empieza el reto', async () => {
  routes = { 'GET /rewards': data(mine()), 'POST /challenges/r/attempts': data(attempt()) };
  render(<MyRewards tab="challenges" />);
  expect(await screen.findByText('60 puntos')).toBeVisible();
  expect(screen.getByText('3 preguntas · ganas con 60 % · 5 minutos')).toBeVisible();
  expect(screen.getByText('Premio: «Viajera» y 50 puntos')).toBeVisible();
  await userEvent.click(button('Empezar: Capitales'));
  await vi.waitFor(() => expect(location.pathname).toBe('/mi-ruta/retos/intento/a'));
});

it('una insignia ganada dice cuándo; la que falta, cuánto lleva', async () => {
  routes = { 'GET /rewards': data(mine()) };
  render(<MyRewards tab="badges" />);
  const [first, second] = await screen.findAllByRole('listitem');
  expect(within(first as HTMLElement).getByText('2 de 5')).toBeVisible();
  expect(within(first as HTMLElement).getByText('Domina 5 niveles al practicar')).toBeVisible();
  expect(within(second as HTMLElement).getByText(/^Ganada el/)).toBeVisible();
  expect(within(second as HTMLElement).getByText('Termina el curso')).toBeVisible();
});

it('al responder la última dice que ganó y qué se lleva', async () => {
  routes = {
    'GET /challenge-attempts/a': data(attempt()),
    'POST /challenge-attempts/a/questions/1': correct(false),
    'POST /challenge-attempts/a/questions/2': correct(true, true),
  };
  render(<ChallengeRun id="a" />);
  for (const next of ['Siguiente', 'Ver resultado']) {
    await userEvent.type(await screen.findByRole('textbox'), 'Lima');
    await userEvent.click(button('Comprobar'));
    await userEvent.click(await screen.findByRole('button', { name: next }));
  }
  expect(screen.getByRole('heading', { name: '¡Reto ganado!' })).toBeVisible();
  expect(screen.getByText('2 de 2 correctas')).toBeVisible();
  expect(screen.getByText('La insignia ya es tuya, con 50 puntos más.')).toBeVisible();
});

it('terminar antes pregunta, y muestra el resultado del servidor', async () => {
  routes = {
    'GET /challenge-attempts/a': data(attempt()),
    'POST /challenge-attempts/a/finish': data(
      attempt({ finished: true, reason: 'SUBMITTED', percent: 0, questions: [] }),
    ),
  };
  render(<ChallengeRun id="a" />);
  await userEvent.click(await screen.findByRole('button', { name: 'Terminar ahora' }));
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByText('Te faltan 2 preguntas. Contarán como falladas.')).toBeVisible();
  await userEvent.click(within(dialog).getByRole('button', { name: 'Terminar ahora' }));
  expect(await screen.findByRole('heading', { name: 'Esta vez no alcanzó' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Revisar mis respuestas' })).toBeNull();
});

it('al llegar a cero el reloj entrega solo', async () => {
  routes = {
    'GET /challenge-attempts/a': data(attempt({ seconds_left: 0 })),
    'POST /challenge-attempts/a/finish': data(
      attempt({ finished: true, reason: 'TIME', percent: 0, questions: [] }),
    ),
  };
  render(<ChallengeRun id="a" />);
  expect(await screen.findByText(/^Se acabó el tiempo/)).toBeVisible();
  expect(sent('POST /challenge-attempts/a/finish')).toHaveLength(1);
});

it('crear un reto avisa si faltan preguntas de ese nivel', async () => {
  routes = { 'GET /rewards/manage': data(managed()), 'POST /challenges': data(managed()) };
  render(<Manage tab="challenges" />);
  // Vacío, el botón está también donde irá la lista
  await userEvent.click(
    (await screen.findAllByRole('button', { name: 'Crear reto' }))[0] as HTMLElement,
  );
  await userEvent.type(screen.getByLabelText('Nombre'), 'Capitales');
  await userEvent.click(screen.getByRole('checkbox', { name: /Capitales/ }));
  expect(screen.getByText(/^Hay 3 preguntas de ese nivel y el reto pide 5/)).toBeVisible();
  // Lo que casi nunca se cambia está plegado, y no se pierde
  expect(screen.getByLabelText('Preguntas')).not.toBeVisible();
  await userEvent.click(screen.getByText('Más opciones'));
  await userEvent.clear(screen.getByLabelText('Preguntas'));
  await userEvent.type(screen.getByLabelText('Preguntas'), '3');
  expect(screen.getByText('Hay 3 preguntas para elegir al azar.')).toBeVisible();
  await userEvent.type(screen.getByLabelText('Nombre de la insignia (opcional)'), 'Viajera');
  await userEvent.click(screen.getByRole('radio', { name: 'Mundo' }));
  await userEvent.click(screen.getByRole('radio', { name: 'Color 2' }));
  await userEvent.click(button('Guardar'));
  await vi.waitFor(() =>
    expect(sent('POST /challenges')).toEqual([
      {
        title: 'Capitales',
        description: '',
        topic_ids: ['t'],
        level: 1,
        questions: 3,
        goal: 80,
        minutes: null,
        points: 50,
        badge: look,
      },
    ]),
  );
});

it('el docente publica lo suyo y solo mira lo ajeno', async () => {
  const one = (over: Partial<Challenge>): Challenge => ({
    ...challenge,
    topics: ['Geografía'],
    topic_ids: ['t'],
    status: 'DRAFT',
    enough: false,
    mine: true,
    won: 0,
    ...over,
  });
  routes = {
    'GET /rewards/manage': data(
      managed({
        challenges: [
          one({}),
          one({ id: 's', title: 'Ajeno', status: 'PUBLISHED', enough: true, mine: false, won: 2 }),
        ],
      }),
    ),
    'POST /challenges/r/publish': () =>
      json({ message: 'x', errors: { publish: ['Solo hay 1 pregunta del nivel 2.'] } }, 422),
  };
  render(<Manage tab="challenges" />);
  const [, other] = await screen.findAllByRole('listitem');
  expect(within(other as HTMLElement).queryByRole('button')).toBeNull();
  expect(within(other as HTMLElement).getByText('Ganaron 2 alumnos')).toBeVisible();
  await userEvent.click(button('Publicar: Capitales'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Solo hay 1 pregunta del nivel 2.');
});

it('en un curso no se ofrecen los niveles, y terminarlo no pide cuántos', async () => {
  routes = { 'GET /rewards/manage': data(managed()), 'POST /badges': data(managed()) };
  render(<Manage tab="badges" />);
  await userEvent.click(
    (await screen.findAllByRole('button', { name: 'Crear insignia' }))[0] as HTMLElement,
  );
  const rule = screen.getByLabelText('Se gana por');
  expect(within(rule).queryByRole('option', { name: /Niveles/ })).toBeNull();
  await userEvent.selectOptions(rule, 'COURSES');
  expect(screen.queryByLabelText('Cuántos')).toBeNull();
  await userEvent.type(screen.getByLabelText('Nombre'), 'Meta');
  await userEvent.click(button('Guardar'));
  await vi.waitFor(() =>
    expect(sent('POST /badges')).toEqual([
      {
        name: 'Meta',
        drawing: 'medal',
        color: 1,
        description: '',
        rule: 'COURSES',
        goal: 1,
        course_id: 'c',
        active: true,
      },
    ]),
  );
});
