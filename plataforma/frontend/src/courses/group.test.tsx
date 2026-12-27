import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { WriteMissing } from '../grades/WriteMissing';
import { Glossary } from '../participation/Glossary';
import { MyClasses, MyClassmates } from './LearnGroup';

let routes: Record<string, unknown>;
let sent: { url: string; body: unknown }[];

beforeEach(() => {
  sent = [];
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${url.replace(/^.*\/api\/v1/, '')}`;
    if (init?.body) sent.push({ url: key, body: JSON.parse(init.body as string) as unknown });
    return Promise.resolve(
      new Response(JSON.stringify(routes[key] ?? {}), { status: key in routes ? 200 : 404 }),
    );
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('separa las clases que vienen de las que ya pasaron, y no enlaza la que no se le abre', async () => {
  const at = (days: number) => new Date(Date.now() + days * 864e5).toISOString();
  const one = { minutes: 45, cancelled: false, recording: false, locked: false };
  routes = {
    'GET /learn/courses/c1/classes': {
      data: {
        live: [
          { ...one, id: 'a', title: 'El átomo', starts_at: at(-3), recording: true },
          { ...one, id: 'b', title: 'La célula', starts_at: at(2) },
          { ...one, id: 'c', title: 'El examen', starts_at: at(5), locked: true },
        ],
        week: [],
      },
    },
  };
  render(<MyClasses courseId="c1" />);
  expect(await screen.findByText('Próximas clases')).toBeTruthy();
  expect(screen.getByText('Tiene grabación')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'La célula' }).getAttribute('href')).toContain(
    '/cursos/c1/b',
  );
  expect(screen.queryByRole('link', { name: 'El examen' })).toBeNull();
  expect(screen.queryByText('Horario de la semana')).toBeNull();
});

it('muestra a sus compañeros por su nombre', async () => {
  routes = {
    'GET /learn/courses/c1/people': {
      data: {
        teachers: ['Elsa Paredes'],
        students: [
          { name: 'Ana Ruiz', me: true },
          { name: 'Beto Sosa', me: false },
        ],
      },
    },
  };
  render(<MyClassmates courseId="c1" />);
  expect(await screen.findByText('2 alumnos')).toBeTruthy();
  expect(screen.getByText('Tú').closest('li')?.textContent).toContain('Ana Ruiz');
  expect(screen.getByText('Docente').closest('li')?.textContent).toContain('Elsa Paredes');
});

it('el glosario se filtra por categoría', async () => {
  const word = { author: null, pending: false, can_delete: false };
  render(
    <Glossary
      courseId="c1"
      itemId="g1"
      sample={{
        text: '',
        review: false,
        staff: false,
        can_add: false,
        categories: ['Química'],
        entries: [
          { ...word, id: '1', term: 'Mol', meaning: 'Cantidad', category: 'Química' },
          { ...word, id: '2', term: 'Fuerza', meaning: 'Mueve', category: null },
        ],
      }}
    />,
  );
  await userEvent.click(await screen.findByRole('button', { name: 'Química' }));
  expect(screen.queryByText('Fuerza')).toBeNull();
  expect(screen.getByText('Mol')).toBeTruthy();
});

it('el docente les escribe a quienes faltan y ve a cuántos les llegó', async () => {
  routes = { 'POST /courses/c1/items/t1/missing': { data: { sent: 3 } } };
  render(<WriteMissing course="c1" item="t1" left={3} />);
  await userEvent.click(screen.getByRole('button', { name: 'Escribirles a los 3 que faltan' }));
  await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  await waitFor(() => expect(screen.getByText('Enviado a 3 personas')).toBeTruthy());
  expect(sent[0]?.body).toEqual({ text: expect.stringContaining('a tiempo') as string });
});
