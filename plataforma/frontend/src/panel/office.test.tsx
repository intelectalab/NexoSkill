import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { InstitutionPage } from '../institution/InstitutionPage';
import { PLAIN } from '../template';
import type { Trend } from './api';
import { Change, ticks, TrendChart } from './Chart';

const trend: Trend = {
  now: 130,
  before: 50,
  series: [
    { from: '2026-12-20', now: 100, before: 50 },
    { from: '2026-12-21', now: 30, before: 0 },
  ],
};
let routes: Record<string, unknown>;
let asked: string[];
let level: string;

beforeEach(() => {
  history.replaceState(null, '', '/');
  localStorage.clear();
  asked = [];
  level = 'HIGHER';
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  const course = (id: string, students: number, progress: number) => ({
    id,
    title: `Curso ${id}`,
    students,
    progress,
    graded: 0,
    passing: 0,
  });
  routes = {
    '/session': { id: 'yo', first_name: 'Luz', last_name: 'M', email: null, role: 'COORDINATOR' },
    '/notices': { unread: 0, items: [] },
    '/panel/layout': null,
    '/panel': {
      students: 10,
      risk: 2,
      questions: 0,
      courses: [course('c1', 9, 50), course('c2', 1, 100)],
      help: [],
    },
    '/panel/institution': {
      enrollments: { ...trend, now: 3, before: 0 },
      active: { now: 4, all: 10 },
      ungraded: { answers: 1, tasks: 0 },
      invited: 1,
      teachers: [{ id: 'd', name: 'Elsa Paredes', courses: 1, last_seen: null }],
    },
    '/panel/visits': [],
    '/sales/summary': {
      income: trend,
      waiting: 2,
      late: { orders: 1, amount: 40 },
      methods: [{ method: 'YAPE', amount: 100 }],
      products: [{ title: 'Álgebra', sales: 7 }],
      subscribers: {
        paying: 5,
        monthly: 250,
        late: 1,
        plans: [{ title: 'Tres cursos', people: 6 }],
      },
    },
    '/support/desk/recent': { waiting: 2, minutes: 240, latest: [] },
    '/complaints': [],
    '/audit': [
      { id: '1', at: '2026-12-20T10:00:00Z', who: 'Luz M', what: 'publicó un curso', group: null },
    ],
    '/courses': [],
    '/agenda': [],
    '/announcements': [],
  };
  vi.stubGlobal('fetch', (url: string) => {
    const path = url.replace('/api/v1', '').split('?')[0] ?? '';
    asked.push(url.replace('/api/v1', ''));
    const data =
      path === '/institution'
        ? {
            name: 'Uno',
            brand_color: '#0b5fb3',
            level,
            logo: null,
            template: { ...PLAIN, off: level === 'HIGHER' ? ['sales'] : [] },
          }
        : routes[path];
    return data === undefined
      ? Promise.reject(new Error(path))
      : Promise.resolve(
          new Response(
            JSON.stringify({ data, waiting: 0, meta: { total: 0, page: 1, pages: 1 }, groups: {} }),
          ),
        );
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const figure = (name: string) =>
  within(screen.getByRole('list', { name: 'Resumen' }))
    .getByText(name)
    .closest('li');

it('donde no se vende muestra matrículas, activos, avance y consultas, y no pide las ventas', async () => {
  render(<InstitutionPage />);
  await screen.findByText(/persona invitada aún no entra/);
  expect(figure('Matrículas nuevas')).toHaveTextContent('3Antes no hubo');
  expect(figure('Alumnos activos')).toHaveTextContent('4 de 10Entraron en 30 días');
  // Pesa cada alumno: nueve al 50 % y uno al 100 %
  expect(figure('Avance promedio')).toHaveTextContent('55%');
  expect(figure('Consultas abiertas')).toHaveTextContent('Respuesta media: 4 h');
  expect(screen.queryByRole('heading', { name: 'Ingresos' })).toBeNull();
  expect(asked.some((a) => a.startsWith('/sales'))).toBe(false);
  expect(screen.getByText(/publicó un curso/)).toBeInTheDocument();
  expect(screen.getByText('1 curso · nunca entró')).toBeVisible();
});

it('donde se vive de vender van primero los ingresos y los planes', async () => {
  level = 'ACADEMY';
  render(<InstitutionPage />);
  await screen.findByText(/pagos esperan tu confirmación/);
  expect(figure('Ingresos')).toHaveTextContent('▲ 160%');
  expect(figure('Suscriptores que pagan')).toHaveTextContent('5');
  expect(figure('Ingreso mensual fijo')).toHaveTextContent('250');
  const titles = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
  expect(titles.slice(0, 4)).toEqual([
    'Pendientes',
    'Ingresos',
    'Cursos más elegidos',
    'Suscriptores por plan',
  ]);
  expect(titles).not.toContain('Cuándo entran');
  // Lo que empieza apagado se enciende al personalizar
  await userEvent.click(screen.getByRole('button', { name: 'Personalizar' }));
  expect(screen.getByRole('checkbox', { name: 'Cuándo entran' })).not.toBeChecked();
  // Otro periodo pide otras cifras
  await userEvent.click(screen.getByRole('button', { name: '7 días' }));
  await waitFor(() => expect(asked).toContain('/sales/summary?days=7'));
});

it('la gráfica se lee sin verla: en una frase y en una tabla con todos los valores', async () => {
  render(<TrendChart name="Ingresos" trend={trend} show={(n) => `S/ ${String(n)}`} />);
  expect(
    screen.getByRole('img', { name: 'Ingresos: S/ 130 en este periodo y S/ 50 en el anterior.' }),
  ).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Ver tabla' }));
  expect(screen.getByRole('row', { name: /Total S\/ 130 S\/ 50/ })).toBeInTheDocument();
  expect(screen.getAllByRole('row')).toHaveLength(4);
});

it('las marcas son redondas, llegan al valor más alto y nunca son fracciones de persona', () => {
  expect(ticks(1)).toEqual([0, 1]);
  expect(ticks(3)).toEqual([0, 1, 2, 3]);
  expect(ticks(247)).toEqual([0, 100, 200, 300]);
  for (const max of [0, 0.5, 7, 19, 99, 12345]) {
    const marks = ticks(max);
    expect(marks.at(-1)).toBeGreaterThanOrEqual(max);
    expect(marks.length).toBeLessThanOrEqual(5);
  }
});

it('sin periodo anterior no inventa un porcentaje', () => {
  render(<Change trend={{ ...trend, before: 0 }} />);
  expect(screen.getByText('Antes no hubo')).toBeInTheDocument();
  expect(screen.queryByText(/%/)).toBeNull();
});

const garden = {
  children: 14,
  present: 5,
  unmarked: 9,
  untold: 3,
  games: { assigned: 4, percent: 27 },
  course_id: null,
  rooms: [{ id: 'g1', name: 'Sala Amarilla', children: 6, present: 5, teachers: ['Carla Ruiz'] }],
  help: [{ id: 'n1', name: 'Killa Prueba', areas: ['MATH'] }],
  more_help: 0,
};
const ofGarden = (role: string) => {
  level = 'KINDER';
  routes = {
    ...routes,
    '/session': { id: 'yo', first_name: 'Luz', last_name: 'M', email: null, role },
    '/kinder/today': role === 'TEACHER' ? { ...garden, course_id: 'c1' } : garden,
    '/messages': [{ last_mine: false }, { last_mine: true }],
    '/announcements': [
      { id: 'a', title: 'Paseo', at: '2026-12-20T10:00:00Z', acks: { done: 2, of: 14 } },
      { id: 'b', title: 'Aviso', at: '2026-12-20T10:00:00Z', acks: { done: 3, of: 3 } },
      { id: 'c', title: 'Otro', at: '2026-12-20T10:00:00Z', acks: null },
    ],
    '/classrooms': [],
    '/grading': [],
  };
};
const boxes = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);

it('la dirección de un jardín ve el día: niños, mensajes, confirmaciones y juegos', async () => {
  ofGarden('COORDINATOR');
  render(<InstitutionPage />);
  expect(await screen.findByRole('link', { name: /Registrar la asistencia \(9\)/ })).toBeVisible();
  expect(figure('Niños hoy')).toHaveTextContent('5 de 149 sin registrar');
  expect(figure('Mensajes sin responder')).toHaveTextContent('1De las familias');
  expect(figure('Confirmaciones que faltan')).toHaveTextContent('12En 1 comunicado');
  expect(figure('Juegos terminados')).toHaveTextContent('27%4 asignados');
  expect(boxes().slice(0, 2)).toEqual(['Por hacer hoy', 'Aulas']);
  expect(boxes()).not.toContain('Cuándo entran');
  expect(screen.getByText('Sala Amarilla').closest('li')).toHaveTextContent('Carla Ruiz5 de 6 hoy');
  // La agenda la manda la maestra
  expect(screen.queryByText(/Enviar la agenda/)).toBeNull();
  // Lo demás que espera, como un pago, sigue a la vista
  expect(screen.getByRole('link', { name: /2 pagos esperan/ })).toBeVisible();
});

it('la maestra ve lo suyo y llega directo a la asistencia', async () => {
  ofGarden('TEACHER');
  render(<InstitutionPage />);
  const link = await screen.findByRole('link', { name: /Registrar la asistencia/ });
  expect(boxes().slice(0, 2)).toEqual(['Por hacer hoy', 'Necesitan acompañamiento']);
  expect(screen.getByText('Killa Prueba').closest('li')).toHaveTextContent('Matemática');
  expect(screen.getByRole('link', { name: /Enviar la agenda del día \(3\)/ })).toBeVisible();
  await userEvent.click(link);
  expect(location.pathname).toBe('/cursos/c1');
});
