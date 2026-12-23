import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { InstitutionPage } from '../institution/InstitutionPage';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const counts = { PRESENT: 8, LATE: 1, ABSENT: 1, EXCUSED: 0, percent: 90 };
const luis = { id: 'l', first_name: 'Luis', last_name: 'Rojas', relationship: 'MADRE' };
const eva = { ...luis, id: 'e', first_name: 'Eva' };
const course = {
  id: 'c',
  title: 'Comunicación',
  graded: 1,
  total: 2,
  final: { shown: '16', percent: 80, passes: true },
  finished: 3,
  required: 4,
  percent: 75,
};
const work = (title: string, state: string, at: string | null) => ({
  id: title,
  title,
  type: 'TASK',
  course_id: 'c',
  course: 'Comunicación',
  at,
  state,
});
const overview = {
  ...luis,
  attendance: counts,
  courses: [course],
  pending: [
    work('Cuento', 'CLOSED', '2026-12-01T10:00:00Z'),
    work('Ensayo', 'LATE', '2026-12-20T10:00:00Z'),
    work('Afiche', 'OPEN', null),
  ],
};
const mark = { group: null, share: 50, substitute: false, state: 'DONE', note: null };
const detail = {
  grades: {
    id: 'c',
    title: 'Comunicación',
    final: course.final,
    zero: false,
    pass: '11',
    needed: { state: 'NEEDS', grade: '6' },
    items: [{ ...mark, id: 'i', type: 'TASK', title: 'Ensayo corto', grade: '16' }],
  },
  work: [
    { id: 'i', title: 'Leer el cuento', type: 'TEXT', section: 'S', required: true, done: true },
  ],
};

let mine: { children: unknown[]; waiting: number };
let role: string;
const asked: string[] = [];

beforeEach(() => {
  asked.length = 0;
  role = 'PARENT';
  mine = { children: [luis, eva], waiting: 0 };
  sessionStorage.clear();
  history.replaceState(null, '', '/');
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  const rosa = {
    id: 'r',
    first_name: 'Rosa',
    last_name: 'Díaz',
    email: 'rosa@uno.test',
    code: null,
    birth_date: null,
    role: 'PARENT',
    status: 'ACTIVE',
    needs_authorization: false,
    guardian: null,
    children: [
      { id: 'l', name: 'Luis Rojas', relationship: 'MADRE', confirmed: false, adult: true },
    ],
  };
  const routes: Record<string, () => unknown> = {
    'GET /institution': () => ({ name: 'Colegio Uno', brand_color: '#0b6f5a', level: 'SCHOOL' }),
    'GET /session': () => ({ id: 'yo', first_name: 'Rosa', last_name: 'D', email: null, role }),
    'GET /notices': () => ({ unread: 0, items: [] }),
    'GET /announcements': () => [],
    'GET /family': () => mine,
    'GET /family/l': () => overview,
    'GET /family/e': () => ({ ...overview, ...eva, pending: [], courses: [] }),
    'GET /family/l/courses/c': () => detail,
    'GET /family/l/attendance': () => ({
      total: counts,
      courses: [],
      days: [
        {
          id: 'd',
          course: 'Arte',
          date: '2026-12-15',
          title: null,
          status: 'ABSENT',
          reason: null,
        },
      ],
    }),
    'POST /people/r/children/l/confirm': () => ({
      ...rosa,
      children: [{ ...rosa.children[0], confirmed: true }],
    }),
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').split('?')[0] ?? ''}`;
    asked.push(key);
    if (key === 'GET /people')
      return Promise.resolve(
        json(
          url.includes('role=PARENT')
            ? { data: [rosa], meta: { total: 1, page: 1, pages: 1 } }
            : { data: [], meta: { total: 0, page: 1, pages: 1 } },
        ),
      );
    const route = routes[key];
    return route
      ? Promise.resolve(json({ data: route() }))
      : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('la familia ve cómo va su hijo y cambia al otro sin mezclar datos', async () => {
  render(<InstitutionPage />);
  expect(await screen.findByRole('heading', { level: 1, name: 'Luis Rojas' })).toBeInTheDocument();
  expect(await screen.findByText('90 %')).toBeInTheDocument();
  expect(screen.getByText('Asistió a 9 de 10 clases')).toBeInTheDocument();
  // Lo que ya cerró no cuenta como por entregar
  expect(screen.getByRole('link', { name: /^Por entregar\s*2/ })).toBeInTheDocument();
  expect(screen.queryByText('Cuento')).not.toBeInTheDocument();
  // Nada de lo que mira lo lleva a la actividad del alumno
  expect(screen.queryByRole('link', { name: 'Ensayo' })).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Eva' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Eva Rojas' })).toBeInTheDocument();
  expect(await screen.findByText('Está al día')).toBeInTheDocument();
  expect(screen.queryByText('Ensayo')).not.toBeInTheDocument();
});

it('ve sus notas dichas a la familia, y conserva al elegido entre pantallas', async () => {
  history.replaceState(null, '', '/avances/c');
  render(<InstitutionPage />);
  expect(await screen.findByText('Su promedio hasta ahora')).toBeInTheDocument();
  expect(screen.getByText(/Para aprobar necesita al menos 6/)).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /Ensayo corto/ })).not.toBeInTheDocument();
  expect(screen.getByText('Leer el cuento')).toBeInTheDocument();

  // Eva puede no estar en ese curso: al elegirla se vuelve a la lista
  await userEvent.click(screen.getByRole('button', { name: 'Eva' }));
  expect(location.pathname).toBe('/avances');
  expect(await screen.findByText('Todavía no está en ningún curso.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Luis' }));

  const menu = screen.getAllByRole('navigation', { name: 'Menú principal' })[0] as HTMLElement;
  await userEvent.click(within(menu).getByRole('link', { name: 'Asistencia' }));
  expect(await screen.findByText('Faltó')).toBeInTheDocument();
  await userEvent.click(within(menu).getByRole('link', { name: 'Tareas' }));
  expect(await screen.findByText('Cerró sin que lo terminara')).toBeInTheDocument();
  expect(screen.getByText(/Desde aquí solo miras/)).toBeInTheDocument();
});

it('sin un hijo confirmado explica qué falta y no pide nada de ningún alumno', async () => {
  mine = { children: [], waiting: 1 };
  render(<InstitutionPage />);
  expect(await screen.findByText(/tiene que confirmar de quién eres familia/)).toBeInTheDocument();
  expect(asked.filter((k) => k.startsWith('GET /family/'))).toEqual([]);
});

it('una dirección de otro rol lleva a la familia a su inicio', async () => {
  history.replaceState(null, '', '/calendario');
  render(<InstitutionPage />);
  await screen.findByRole('heading', { level: 1, name: 'Luis Rojas' });
  expect(location.pathname).toBe('/');
  expect(asked).not.toContain('GET /calendar');
});

it('el administrador confirma a un alumno mayor de edad con la advertencia a la vista', async () => {
  role = 'COORDINATOR';
  history.replaceState(null, '', '/alumnos');
  render(<InstitutionPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Familias' }));
  expect(await screen.findByText('Por confirmar')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Ver a Rosa Díaz' }));
  await userEvent.click(screen.getByRole('button', { name: 'Confirmar: Luis Rojas' }));
  expect(
    screen.getByText(/es mayor de edad: confírmalo solo si está de acuerdo/),
  ).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
  expect(await screen.findByText('Confirmado')).toBeInTheDocument();
});
