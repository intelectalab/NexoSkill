import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { InstitutionPage } from '../institution/InstitutionPage';
import { PLAIN } from '../template';
import { texts } from './texts';
import { arranged } from './parts';

let routes: Record<string, unknown>;
let sent: { key: string; body: unknown }[];

const data = {
  students: 9,
  risk: 1,
  questions: 7,
  courses: [{ id: 'c1', title: 'Circuitos', students: 9, progress: 40, graded: 8, passing: 6 }],
  help: [
    {
      id: 'ana',
      name: 'Ana Díaz',
      course: { id: 'c1', title: 'Circuitos' },
      reasons: ['AWAY', 'BEHIND'],
      days: null,
      reminded: false,
    },
  ],
};
const course = (id: string, title: string, published: boolean) => ({
  id,
  title,
  summary: null,
  students: 9,
  published,
  has_changes: false,
});

beforeEach(() => {
  history.replaceState(null, '', '/');
  localStorage.clear();
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  window.scrollTo = () => undefined;
  sent = [];
  routes = {
    'GET /institution': {
      name: 'Instituto Andino',
      brand_color: '#0b5fb3',
      level: 'HIGHER',
      style: 'CLEAN',
      logo: null,
      template: PLAIN,
    },
    'GET /session': {
      id: 'yo',
      first_name: 'Elsa',
      last_name: 'Paredes',
      email: null,
      role: 'TEACHER',
    },
    'GET /notices': { unread: 0, items: [] },
    'GET /to-grade': [
      { id: '1', kind: 'TASK', title: 'Informe', student: null },
      { id: '2', kind: 'ANSWERS', title: 'Parcial', student: null },
      { id: '3', kind: 'ANSWERS', title: 'Parcial', student: null },
    ],
    'GET /panel': data,
    'GET /panel/layout': null,
    'GET /panel/visits': [
      { weekday: 1, slot: 6, visits: 4 },
      { weekday: 2, slot: 6, visits: 1 },
      { weekday: 2, slot: -1, visits: 2 },
    ],
    'GET /courses': [course('c1', 'Circuitos', true), course('c2', 'Redes', false)],
    'GET /calendar': [
      {
        id: 'e',
        kind: 'CLASS',
        at: new Date(Date.now() + 86_400_000).toISOString(),
        title: 'Repaso',
        course: null,
        minutes: 60,
        path: null,
        url: null,
        done: false,
        cancelled: false,
        event: null,
      },
    ],
    'GET /announcements': [],
    'GET /classrooms': [],
    'GET /follow-up/people': [{ id: 'ana', name: 'Ana Díaz', detail: 'ana@x.test' }],
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1/, '');
    const key = `${init.method ?? 'GET'} ${path}`;
    sent.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : null });
    if (key.startsWith('POST')) return Promise.resolve(new Response(null, { status: 204 }));
    if (key === 'PUT /panel/layout')
      return Promise.resolve(
        new Response(JSON.stringify({ data: (sent.at(-1)?.body as { blocks: unknown }).blocks })),
      );
    if (!(key in routes))
      return Promise.resolve(new Response(JSON.stringify({ message: key }), { status: 404 }));
    return Promise.resolve(new Response(JSON.stringify({ data: routes[key] })));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const box = async (name: string) =>
  within((await screen.findByRole('heading', { level: 2, name })).parentElement as HTMLElement);

it('saluda, cuenta lo que espera y separa respuestas de tareas', async () => {
  render(<InstitutionPage />);
  expect(
    await screen.findByRole('heading', {
      level: 1,
      name: `${texts.greeting(new Date().getHours())}, Elsa`,
    }),
  ).toBeVisible();
  const pending = await box('Pendientes');
  expect(await pending.findByText(/respuestas abiertas sin nota/)).toHaveTextContent('2');
  expect(pending.getByText(/tarea entregada espera nota/)).toHaveTextContent('1');
  expect(pending.getByText(/alumno necesita acompañamiento/)).toHaveTextContent('1');
  expect(screen.getByText('4', { selector: 'header b' })).toBeInTheDocument();
  const figures = within(screen.getByRole('list', { name: 'Resumen' }));
  expect(figures.getAllByRole('link').map((a) => a.textContent)).toEqual([
    'Por calificar3Respuestas y tareas',
    'Mis cursos19 alumnos',
    'En riesgo1Con dos alertas o más',
    'Clases próximas1En los próximos 30 días',
    'Preguntas propias7En tu banco',
  ]);
  // El menú también cuenta lo que espera nota
  const nav = within(
    screen.getAllByRole('navigation', { name: 'Menú principal' })[0] as HTMLElement,
  );
  expect(nav.getByRole('link', { name: /Por calificar/ })).toHaveTextContent('3 pendientes');
});

it('en Cursos, un borrador no inventa avance ni notas', async () => {
  render(<InstitutionPage />);
  const table = await box('Cursos');
  const rows = (await table.findAllByRole('row')).slice(1);
  expect(rows[0]).toHaveTextContent('Circuitos940%6 de 8');
  expect(rows[1]).toHaveTextContent('Borrador');
  expect(rows[1]).toHaveTextContent('Sin notas todavía');
});

it('avisa a quien lo necesita, una sola vez', async () => {
  render(<InstitutionPage />);
  const help = await box('Alumnos que necesitan ayuda');
  expect(await help.findByText('Circuitos · nunca entró, avance bajo')).toBeInTheDocument();
  await userEvent.click(help.getByRole('button', { name: 'Avisar: Ana Díaz' }));
  expect(await help.findByRole('button', { name: 'Avisado: Ana Díaz' })).toBeDisabled();
  expect(sent.find((s) => s.key === 'POST /follow-up/ana/remind')?.body).toEqual({
    course_id: 'c1',
  });
});

it('el mapa dice con palabras cuándo entran más, y el periodo lo vuelve a pedir', async () => {
  render(<InstitutionPage />);
  const map = await box('Cuándo entran');
  expect(await map.findByRole('img', { name: /más los lunes de 19 a 21 h/ })).toBeInTheDocument();
  expect(map.getByText(/antes de las 7 p. m..*7 a. m. hubo 2 entradas/)).toBeInTheDocument();
  const asked = () => sent.filter((s) => s.key === 'GET /panel/visits').length;
  const before = asked();
  routes['GET /panel/visits'] = [];
  await userEvent.click(screen.getByRole('button', { name: '7 días' }));
  expect(await map.findByText('Se verá cuando tus alumnos entren.')).toBeInTheDocument();
  expect(asked()).toBe(before + 1);
});

it('cada quien quita y ordena las partes, y se guarda', async () => {
  render(<InstitutionPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Personalizar' }));
  await userEvent.click(screen.getByRole('checkbox', { name: 'Atajos' }));
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Atajos' })).toBeNull());
  await userEvent.click(screen.getByRole('button', { name: 'Subir Cursos' }));
  const last = sent.filter((s) => s.key === 'PUT /panel/layout').at(-1)?.body as {
    blocks: { id: string; on: boolean }[];
  };
  expect(last.blocks.slice(0, 2).map((b) => b.id)).toEqual(['courses', 'pending']);
  expect(last.blocks.at(-1)).toEqual({ id: 'shortcuts', on: false });
  await userEvent.click(screen.getByRole('button', { name: 'Volver al orden original' }));
  expect(await screen.findByRole('heading', { name: 'Atajos' })).toBeInTheDocument();
});

it('una parte nueva aparece aunque el orden se guardara antes, y una que ya no existe se ignora', () => {
  const next = arranged(
    [
      { id: 'news', on: false },
      { id: 'vieja' as 'news', on: true },
    ],
    ['pending', 'news', 'income', 'help'],
    ['help'],
  );
  expect(next).toEqual([
    { id: 'news', on: false },
    { id: 'pending', on: true },
    { id: 'income', on: true },
    { id: 'help', on: false },
  ]);
});

it('con Ctrl K encuentra a un alumno y abre su ficha', async () => {
  render(<InstitutionPage />);
  await screen.findByRole('heading', { level: 1, name: /Elsa/ });
  await userEvent.keyboard('{Control>}k{/Control}');
  const search = screen.getByRole('combobox', { name: /Busca una pantalla/ });
  await userEvent.type(search, 'simulacros');
  expect(screen.getByRole('option', { name: /^Simulacros/ })).toBeInTheDocument();
  await userEvent.clear(search);
  await userEvent.type(search, 'ana díaz');
  await userEvent.click(await screen.findByRole('option', { name: /Ana Díaz/ }));
  expect(location.pathname).toBe('/alumnos/ana');
});

it('«Crear» ofrece lo que puede crear y abre el formulario al llegar', async () => {
  render(<InstitutionPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Crear' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Crear' }));
  expect(dialog.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
    'Curso',
    'Simulacro',
    'Pregunta',
    'Evaluación en un curso',
    'Anuncio',
    'Evento',
  ]);
  await userEvent.click(dialog.getByRole('button', { name: 'Curso' }));
  expect(location.pathname).toBe('/cursos');
  expect(await screen.findByRole('dialog', { name: /curso/i })).toBeInTheDocument();
});

it('quien solo pasa lista no ve cifras que no le tocan', async () => {
  routes['GET /session'] = {
    ...(routes['GET /session'] as object),
    permissions: ['attendance.take'],
  };
  render(<InstitutionPage />);
  await screen.findByRole('heading', { level: 1, name: /Elsa/ });
  expect(screen.queryByRole('heading', { name: 'Pendientes' })).toBeNull();
  expect(screen.queryByText('En riesgo')).toBeNull();
  expect(screen.queryByRole('button', { name: '7 días' })).toBeNull();
  expect(sent.map((s) => s.key)).not.toContain('GET /panel');
  expect(sent.map((s) => s.key)).not.toContain('GET /to-grade');
});

it('saluda según la hora', () => {
  expect([0, 11, 12, 18, 19].map(texts.greeting)).toEqual([
    'Buenos días',
    'Buenos días',
    'Buenas tardes',
    'Buenas tardes',
    'Buenas noches',
  ]);
});
