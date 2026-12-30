import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Managed, Mock, MockAttempt, MockInfo, MyMock } from './api';
import { Manage } from './Manage';
import { MockRun } from './MockRun';
import { MyMocks } from './MyMocks';
import { Results } from './Results';
import { draftFrom } from './templates';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const data = (value: unknown) => () => json({ data: value });
let routes: Record<string, () => Response>;
const calls: { key: string; body: unknown }[] = [];
const sent = (key: string) => calls.filter((c) => c.key === key).map((c) => c.body);
const button = (name: string | RegExp) => screen.getByRole('button', { name });

beforeEach(() => {
  calls.length = 0;
  history.replaceState(null, '', '/cursos/h/simulacros');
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

const info: MockInfo = {
  id: 'm',
  course_id: 'h',
  title: 'Admisión 1',
  instructions: 'Usa lápiz y papel.',
  minutes: 30,
  penalty: 0.25,
  pass: 8,
  opens_at: null,
  closes_at: null,
  areas: [
    { name: 'Capitales', questions: 3 },
    { name: 'Ríos', questions: 3 },
  ],
  questions: 6,
  max: 24,
  state: 'OPEN',
  open: null,
  attempts_max: 2,
  attempts_left: 1,
};
const mine = (over: Partial<MyMock> = {}): MyMock => ({
  ...info,
  course: null,
  attempts: [{ id: 'a1', number: 1, points: 7.25, max: 24, finished_at: '2026-12-22 10:00:00+00' }],
  ...over,
});
const area = (over = {}) => ({
  name: 'Capitales',
  right: 2,
  wrong: 1,
  blank: 0,
  partial: 0,
  total: 3,
  points: 7.75,
  max: 12,
  ...over,
});
const attempt = (over: Partial<MockAttempt> = {}): MockAttempt => ({
  attempt: {
    id: 'a2',
    number: 2,
    running: false,
    reason: 'SUBMITTED',
    answers_shown: false,
    answers: 'NEVER',
    percent: 30.21,
    seconds_left: null,
    grace: false,
    rules: {
      behaviour: 'DEFERRED',
      per_page: 1,
      sequential: false,
      expired: 'SUBMIT',
      wrong_penalty: 0,
      partial: true,
      max_exits: null,
    },
    page: null,
    exits: 0,
    total: 6,
    questions: [],
  },
  mock: info,
  practice: true,
  result: {
    points: 7.25,
    max: 24,
    minutes: 12,
    passed: false,
    areas: [area(), area({ name: 'Ríos', right: 0, wrong: 2, blank: 1, points: -0.5 })],
    rank: { place: 12, of: 48 },
  },
  ...over,
});

it('el alumno ve qué trae y confirma antes de que corra el tiempo', async () => {
  routes = {
    'GET /mocks?course=h': data({ mocks: [mine()] }),
    'POST /mocks/m/attempts': data({ id: 'a2' }),
  };
  render(<MyMocks course="h" />);
  expect(await screen.findByText('Un simulacro no cuenta para tu nota.')).toBeTruthy();
  const row = screen.getByRole('row', { name: /Admisión 1/ });
  expect(row.textContent).toMatch(/Preguntas: 6.*Tiempo: 30 min.*Tu mejor puntaje: 7.25 de 24/);
  expect(screen.getByText(/Máximo 24 puntos/)).toBeTruthy();
  expect(screen.getByText(/Cada error resta 0.25. En blanco no suma ni resta./)).toBeTruthy();
  expect(screen.getByText(/Te queda 1 de 2 intentos/)).toBeTruthy();
  await userEvent.click(button('Volver a dar: Admisión 1'));
  expect(sent('POST /mocks/m/attempts')).toHaveLength(0);
  await userEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Empezar' }),
  );
  await vi.waitFor(() => expect(location.pathname).toBe('/cursos/h/simulacros/a2'));
});

it('uno en curso se retoma sin preguntar, y uno que no empieza no tiene botón', async () => {
  routes = {
    'GET /mocks?course=h': data({
      mocks: [
        mine({ state: 'RUNNING', open: 'a9', attempts: [] }),
        mine({
          id: 'n',
          title: 'Otro',
          state: 'SOON',
          attempts: [],
          opens_at: '2030-01-05T14:00:00Z',
        }),
      ],
    }),
  };
  render(<MyMocks course="h" />);
  expect(await screen.findByText(/Empieza el/)).toBeTruthy();
  expect(screen.getAllByRole('button')).toHaveLength(1);
  await userEvent.click(button('Seguir: Admisión 1'));
  expect(location.pathname).toBe('/cursos/h/simulacros/a9');
});

it('el resultado dice el puntaje, el puesto propio, cada área y por dónde empezar', async () => {
  routes = { 'GET /mock-attempts/a2': data(attempt()) };
  render(<MockRun course="h" id="a2" />);
  expect(await screen.findByText('Puesto 12 de 48')).toBeTruthy();
  expect(screen.getByText('Es práctica: no cuenta para tu nota.')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Ir a practicar' })).toHaveAttribute(
    'href',
    '/cursos/h/practicar',
  );
  expect(screen.getByText('Te faltaron 0.75 puntos para el mínimo.')).toBeTruthy();
  expect(screen.getByText('0 bien, 2 mal, 1 en blanco')).toBeTruthy();
  // Un área bajo cero se escribe tal cual y su barra queda vacía
  expect(screen.getByText('-0.5 de 12')).toBeTruthy();
  expect(screen.getByRole('progressbar', { name: 'Ríos' }).getAttribute('aria-valuenow')).toBe('0');
  expect(screen.getByText(/te faltan 12.5/)).toBeTruthy();
  expect(screen.getByText(/decidió no mostrar las respuestas/)).toBeTruthy();
});

it('en marcha, avisa que lo que deje en blanco no resta', async () => {
  const running = attempt({ result: null });
  running.attempt = {
    ...running.attempt,
    running: true,
    seconds_left: 1800,
    questions: [
      {
        id: 'q',
        kind: 'single',
        points: 4,
        position: 1,
        prompt: { stem: '¿Capital del Perú?', options: [{ id: 'l', text: 'Lima' }] },
        response: null,
        answered: false,
        problem: null,
      },
    ],
  };
  routes = { 'GET /mock-attempts/a2': data(running) };
  render(<MockRun course="h" id="a2" />);
  expect((await screen.findByRole('timer')).textContent).toContain('30:00');
  await userEvent.click(
    screen.getAllByRole('button', { name: 'Terminar y entregar' })[0] as Element,
  );
  expect(screen.getByRole('dialog', { name: '¿Entregar el simulacro?' }).textContent).toContain(
    'Dejas 1 pregunta en blanco: no suma ni resta.',
  );
});

const topic = (id: string, unit: string, course: string | null = null) => ({
  id,
  unit,
  title: id,
  course_id: course,
  course,
  counts: { 1: 2, 2: 4 },
});
const managed = (over: Partial<Managed> = {}): Managed => ({
  topics: [
    topic('Capitales', 'Geografía'),
    topic('Ríos', 'Geografía'),
    topic('Incas', 'Perú', 'h'),
  ],
  mocks: [],
  ...over,
});
const saved: Mock = {
  id: 'm',
  title: 'Admisión 1',
  instructions: '',
  course_id: 'h',
  penalty: 0.25,
  pass: null,
  minutes: 30,
  attempts: 1,
  opens_at: null,
  closes_at: null,
  answers: 'END',
  show_rank: true,
  status: 'PUBLISHED',
  mine: true,
  taken: 0,
  areas: [
    { name: 'Capitales', topics: ['Capitales'], level: 'ANY', count: 5, points: 4, questions: [] },
  ],
};

it('una plantilla arma un área por unidad: primero lo del curso y después el banco general', () => {
  const draft = draftFrom('QUICK', managed(), 'h');
  expect(draft.course_id).toBe('h');
  expect(draft.areas).toMatchObject([
    { name: 'Perú', topics: ['Incas'], count: 5 },
    { name: 'Geografía', topics: ['Capitales', 'Ríos'], count: 5 },
  ]);
  expect(draftFrom('ADMISSION', managed(), 'h')).toMatchObject({ penalty: 0.25, answers: 'CLOSE' });
});

it('el docente crea uno desde una plantilla, ve cómo quedará y lo publica', async () => {
  let n = 0;
  routes = {
    'GET /mocks/manage?course=h': data(managed()),
    'POST /mocks': () =>
      n++ === 0
        ? json({ message: 'Revisa', errors: { publish: ['En «Geografía» hay 1 pregunta.'] } }, 422)
        : json({ data: managed({ mocks: [saved] }) }, 201),
  };
  render(<Manage course="h" />);
  // Vacío, el botón está también donde irá la lista
  await userEvent.click(
    (await screen.findAllByRole('button', { name: 'Crear simulacro' }))[0] as HTMLElement,
  );
  await userEvent.click(button(/Simulacro rápido/));
  expect(screen.getByText('10 preguntas · 15 minutos · máximo 10 puntos')).toBeTruthy();
  const minutes = screen.getByLabelText('Minutos');
  await userEvent.clear(minutes);
  await userEvent.type(minutes, '2');
  expect(screen.getByText('Son 12 segundos por pregunta: es muy poco.')).toBeTruthy();
  await userEvent.click(button('Publicar'));
  expect(await screen.findByText('En «Geografía» hay 1 pregunta.')).toBeTruthy();
  await userEvent.click(button('Publicar'));
  expect(await screen.findByRole('heading', { name: 'Admisión 1' })).toBeTruthy();
  expect(sent('POST /mocks')[0]).toMatchObject({
    title: 'Simulacro rápido',
    publish: true,
    minutes: 2,
    attempts: null,
    course_id: 'h',
    areas: [{ topics: ['Incas'] }, { topics: ['Capitales', 'Ríos'], count: 5, questions: [] }],
  });
});

it('desde «Crear» empieza por la plantilla, y ya no pregunta para quién es', async () => {
  routes = { 'GET /mocks/manage?course=h': data(managed()) };
  render(<Manage course="h" begin />);
  await userEvent.click(await screen.findByRole('button', { name: /^En blanco/ }));
  expect(screen.getByRole('checkbox', { name: /Incas/ })).toBeTruthy();
  expect(screen.queryByLabelText('Para quién')).toBeNull();
});

it('con intentos, sus áreas no se tocan', async () => {
  routes = { 'GET /mocks/manage?course=h': data(managed({ mocks: [{ ...saved, taken: 2 }] })) };
  render(<Manage course="h" />);
  expect(await screen.findByText('Lo empezaron 2 alumnos')).toBeTruthy();
  await userEvent.click(button(/^Editar/));
  expect(screen.getByText(/Duplícalo para hacer otro/)).toBeTruthy();
  expect(screen.getByLabelText('Nombre del área')).toHaveProperty('disabled', false);
  expect(screen.getByRole('group', { name: 'Área 1' })).toHaveProperty('disabled', true);
  expect(screen.queryByRole('button', { name: 'Agregar área' })).toBeNull();
});

it('los resultados muestran el promedio, cada alumno y la que más fallan', async () => {
  const student = (id: string, place: number, points: number) => ({
    id,
    place,
    name: id,
    points,
    minutes: 10,
    finished_at: '2026-12-22',
    areas: [{ right: place, total: 3 }],
  });
  routes = {
    'GET /mocks/m/results': data({
      id: 'm',
      title: 'Admisión 1',
      pass: 6,
      max: 12,
      areas: ['Capitales'],
      students: [student('Ana', 1, 8), student('Beto', 2, -1)],
      hardest: { stem: '¿Capital de Ica?', wrong: 2, seen: 2 },
    }),
  };
  render(<Results course="h" id="m" />);
  expect(await screen.findByText('3.5 de 12')).toBeTruthy();
  expect(screen.getByText('1 de 2')).toBeTruthy();
  expect(screen.getByRole('row', { name: /Beto -1/ })).toBeTruthy();
  expect(screen.getByText('¿Capital de Ica?')).toBeTruthy();
});
