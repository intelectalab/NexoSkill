import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { EVERYONE } from './api';
import { bandsOf } from './bands';
import { Compare } from './Compare';
import { Failed } from './Failed';
import { Marks } from './Marks';

const json = (data: unknown) => new Response(JSON.stringify({ data }));
let routes: Record<string, unknown>;
const asked: string[] = [];

beforeEach(() => {
  asked.length = 0;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string) => {
    asked.push(url.replace('/api/v1', ''));
    const route = routes[url.replace('/api/v1', '').split('?')[0] ?? ''];
    return route
      ? Promise.resolve(json(route))
      : Promise.reject(new Error(`Sin respuesta: ${url}`));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const question = (id: string, stem: string, wrong: number, right: number) => ({
  id,
  items: ['i1'],
  kind: 'single',
  stem,
  topic: 'Capitales',
  answers: 3,
  wrong,
  right,
  tells: null,
  chosen: null,
});

it('lo que más falló el grupo va primero, aunque hayan respondido pocos, y dice quiénes', async () => {
  routes = {
    '/courses/c1/report/questions': {
      students: 3,
      groups: [{ id: 'g1', name: 'Sección A' }],
      questions: [question('q1', '¿Fácil?', 1, 67), question('q2', '¿Difícil?', 2, 33)],
      items: [{ id: 'i1', title: 'Parcial', people: 3, attempts: 4, minutes: 5, average: 50 }],
      topics: [{ topic: 'Capitales', questions: 2, right: 50 }],
    },
    '/courses/c1/report/questions/q2': {
      wrong: [{ id: 'a', name: 'Díaz, Ana' }],
      right: [],
    },
  };
  render(<Failed courseId="c1" whose={{ group: 'g1', own: { f1: 'Lima' } }} />);
  const [first] = await screen.findAllByRole('button', { name: /% de acierto/ });
  expect(first).toHaveTextContent('¿Difícil?Fallaron 2 de 3');
  expect(screen.getByText(/3 de 3 alumnos · 4 intentos · 5 minutos/)).toBeInTheDocument();
  await userEvent.click(first as HTMLElement);
  const dialog = within(screen.getByRole('dialog'));
  expect(await dialog.findByRole('heading', { name: 'La fallaron (1)' })).toBeInTheDocument();
  // La sección y los datos propios se eligen una vez, arriba del informe
  expect(asked[0]).toBe('/courses/c1/report/questions?group=g1&own%5Bf1%5D=Lima');
});

const band = (from: number, count: number) => ({
  from: `${String(from)} de 20`,
  to: `${String(from + 2)} de 20`,
  passing: from === 10 ? 0 : count,
  count,
});

it('las notas dicen promedio, cuántos aprueban y cómo se reparten', async () => {
  routes = {
    '/courses/c1/report/grades': {
      students: 4,
      progress: 50,
      certified: 1,
      days: 12,
      grades: {
        graded: 3,
        passing: 2,
        mean: '13.3 de 20',
        median: '14 de 20',
        pass: '11 de 20',
        bands: [band(0, 0), band(10, 1), band(14, 2)],
      },
      groups: [],
      finished: { now: 0, before: 0, series: [] },
      visits: [],
    },
  };
  render(<Marks courseId="c1" whose={EVERYONE} />);
  expect(await screen.findByText('13.3 de 20')).toBeInTheDocument();
  expect(screen.getByText('2 de 3')).toBeInTheDocument();
  expect(screen.getByText('De 14–16: 2 alumnos')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Matriculados desde'), {
    target: { value: '2027-03-01' },
  });
  expect(asked.at(-1)).toBe('/courses/c1/report/grades?from=2027-03-01&days=90');
});

it('con letras, los tramos de una misma letra se juntan', () => {
  const letter = (from: string, passing: number, count: number) => ({
    from,
    to: 'A',
    passing,
    count,
  });
  const bands = [letter('C', 0, 1), letter('C', 0, 2), letter('A', 3, 3)];
  expect(bandsOf({ graded: 6, passing: 3, mean: 'A', median: 'A', pass: 'A', bands })).toEqual([
    { name: 'C', passing: 0, count: 3 },
    { name: 'A', passing: 3, count: 3 },
  ]);
});

it('los cursos se comparan y se filtran por docente', async () => {
  const course = (id: string, title: string, teacher: string) => ({
    id,
    title,
    category: null,
    teachers: [teacher],
    students: 4,
    progress: 50,
    finished: 1,
    mean: null,
    graded: 0,
    passing: 0,
    certified: 1,
    days: 12,
  });
  routes = {
    '/reports/courses': {
      courses: [course('c1', 'Historia', 't1'), course('c2', 'Arte', 't2')],
      teachers: { t1: 'Ana Díaz', t2: 'Beto Paz' },
      categories: [],
    },
  };
  render(<Compare />);
  expect(await screen.findAllByRole('row')).toHaveLength(3);
  await userEvent.selectOptions(screen.getByLabelText('Docente'), 'Beto Paz');
  const row = within(screen.getByRole('row', { name: /Arte/ }));
  expect(row.getAllByText('(25 %)')).toHaveLength(2);
  expect(screen.queryByText('Historia')).not.toBeInTheDocument();
});

it('se eligen los cursos que se comparan', async () => {
  const course = (id: string, title: string) => ({
    id,
    title,
    category: null,
    teachers: [],
    students: 4,
    progress: 50,
    finished: 1,
    mean: null,
    graded: 0,
    passing: 0,
    certified: 1,
    days: 12,
  });
  routes = {
    '/reports/courses': {
      courses: [course('c1', 'Historia'), course('c2', 'Arte'), course('c3', 'Física')],
      teachers: {},
      categories: [],
    },
  };
  render(<Compare />);
  await userEvent.click(await screen.findByRole('checkbox', { name: 'Elegir Historia' }));
  await userEvent.click(screen.getByRole('checkbox', { name: 'Elegir Física' }));
  await userEvent.click(screen.getByRole('button', { name: 'Comparar solo estos 2' }));
  expect(screen.getAllByRole('row')).toHaveLength(3);
  expect(screen.queryByText('Arte')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Ver todos los cursos' }));
  expect(screen.getAllByRole('row')).toHaveLength(4);
});
