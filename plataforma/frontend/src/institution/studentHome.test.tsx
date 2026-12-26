import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { PLAIN, type Template, TemplateContext } from '../template';
import type { Level } from '../theme/palette';
import type { Me } from './api';
import { StudentHome } from './StudentHome';

const me = { id: 'yo', first_name: 'Ana', last_name: 'Díaz', email: null, role: 'STUDENT' } as Me;
const topic = {
  id: 't',
  unit: 'Unidad 1',
  title: 'Fracciones',
  course: 'Matemática',
  mine: true,
  added: false,
  state: 'STARTED',
  mastered: 1,
  total: 3,
  next: 2,
  levels: [],
  before: [],
};
let map: object;

const open = (level: Level, over: Partial<Template> = {}) => {
  const answers: Record<string, unknown> = {
    '/learn/courses': [
      {
        id: 'c',
        title: 'Matemática',
        progress: 40,
        next: { id: 'i', title: 'Leer', type: 'TEXT' },
      },
    ],
    '/practice': map,
  };
  vi.stubGlobal('fetch', (url: string) =>
    Promise.resolve(
      Response.json({ data: answers[url.replace('/api/v1', '').split('?')[0] ?? ''] ?? [] }),
    ),
  );
  render(
    <TemplateContext value={{ ...PLAIN, level, ...over }}>
      <StudentHome me={me} />
    </TemplateContext>,
  );
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('en el colegio sigue su curso, tiene un reto y llega a lo que no está en el menú', async () => {
  map = { topics: [topic], current: 't', streak: { weeks: 3, days: 0 }, today: 0, errors: 2 };
  open('SCHOOL');
  const next = await screen.findByRole('link', { name: 'Continuar' });
  expect(next).toHaveAttribute('href', '/cursos/c/i');
  expect(await screen.findByRole('heading', { name: 'Reto del día: Fracciones' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Repasar 2 errores' })).toBeInTheDocument();
  expect(screen.getByText(/Llevas 3 semanas seguidas/)).toBeInTheDocument();
  expect(screen.getByRole('progressbar', { name: /Matemática/ })).toHaveTextContent('40%');
  const more = within(screen.getByRole('navigation', { name: 'También puedes' }));
  for (const to of ['/mi-ruta', '/horario'])
    expect(more.getAllByRole('link').map((a) => a.getAttribute('href'))).toContain(to);
});

it('en una academia empieza por sus temas; si no tiene, por su curso', async () => {
  map = { topics: [topic], current: 't', streak: { weeks: 0, days: 0 }, today: 0, errors: 0 };
  open('ACADEMY');
  expect(await screen.findByRole('heading', { name: 'Fracciones, nivel 2' })).toBeInTheDocument();
  expect(screen.getByText('1 de 3 niveles dominados')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Continuar' })).toBeNull();
  cleanup();

  map = {
    topics: [{ ...topic, mine: false }],
    current: null,
    streak: { weeks: 0, days: 0 },
    today: 0,
    errors: 0,
  };
  open('ACADEMY');
  expect(await screen.findByRole('link', { name: 'Continuar' })).toBeInTheDocument();
});
