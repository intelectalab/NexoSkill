import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { InstitutionPage } from '../institution/InstitutionPage';
import { placeFor } from '../place';
import { PlatformApp } from '../platform/PlatformApp';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const meta = { total: 1, page: 1, pages: 1 };
const said = (id: string, mine: boolean, author: string, body: string) => ({
  id,
  mine,
  author,
  body,
  at: '2026-12-23 15:00:00+00',
});
const ticket = (more = {}) => ({
  id: 'q1',
  code: 'TK-0001',
  subject: 'No abre el video',
  topic: 'COURSES',
  priority: 'HIGH',
  status: 'OPEN',
  unread: false,
  at: '2026-12-23 15:00:00+00',
  ...more,
});
const sheet = (more = {}) => ({
  id: 'c1',
  code: 'LR-2026-0001',
  kind: 'CLAIM',
  name: 'Sara Quispe',
  document: '45678912',
  email: 'sara@ejemplo.test',
  phone: null,
  address: 'Av. Los Olivos 123',
  guardian: null,
  service: 'Curso de verano',
  amount: '120.50',
  detail: 'Pagué dos veces.',
  request: 'La devolución.',
  at: '2026-12-23 15:00:00+00',
  due_on: '2999-01-13',
  answer: null,
  answered_at: null,
  ...more,
});

let routes: Record<string, () => Response>;
const calls: { key: string; body: unknown }[] = [];
const sent = (key: string) => calls.filter((c) => c.key === key).at(-1)?.body;

/** Sin rol: nadie entró todavía. */
function open(as: string | null, path: string, permissions: string[] | null = null) {
  history.replaceState(null, '', path);
  routes = {
    'GET /institution': () =>
      json({ data: { name: 'Colegio Uno', brand_color: '#0b6f5a', level: 'SCHOOL' } }),
    'GET /session': () =>
      json({
        data: as && {
          id: 'yo',
          first_name: 'Luis',
          last_name: 'Díaz',
          email: 'l@uno.test',
          role: as,
          min_password: 10,
          role_name: 'x',
          permissions,
        },
      }),
    ...routes,
  };
  render(<InstitutionPage />);
}

beforeEach(() => {
  calls.length = 0;
  routes = {};
  HTMLElement.prototype.scrollIntoView = () => undefined;
  window.scrollTo = () => undefined;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').split('?')[0] ?? ''}`;
    calls.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body });
    const route = routes[key];
    return route ? Promise.resolve(route()) : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const mine = (more = {}) => ({
  ...ticket(),
  area: 'Técnica',
  course: null,
  browser: 'Chrome en Android',
  rating: null,
  can_write: true,
  answer_hours: null,
  messages: [],
  ...more,
});
const row = (more = {}) => ({
  ...ticket(),
  who: 'Eva Rojas',
  area_id: 'tec',
  area: 'Técnica',
  assignee_id: null,
  assignee: null,
  due_at: new Date(Date.now() + 90 * 60_000).toISOString(),
  tags: ['video'],
  created_at: '2026-12-23 15:00:00+00',
  ...more,
});
const atDesk = (more = {}) => ({
  ...row(),
  author: 'Eva Rojas',
  browser: 'Chrome en Android',
  page: '/cursos',
  impact: 'BLOCKED',
  course: null,
  rating: null,
  rating_note: null,
  merged_into: null,
  others: [{ id: 'q2', code: 'TK-0002', subject: 'Otra vez el video' }],
  messages: [{ ...said('1', false, 'Eva Rojas', 'Ayuda'), staff: false, internal: false }],
  events: [
    { id: 'e1', who: 'Ana', what: 'AREA', before: 'Pagos', after: 'Técnica', at: row().created_at },
  ],
  ...more,
});
const area = {
  id: 'tec',
  name: 'Técnica',
  topics: ['ACCOUNT'],
  share: 'MANUAL',
  days: [1, 2, 3, 4, 5],
  opens: '08:00',
  closes: '18:00',
  hours: { URGENT: 1, HIGH: 4, MEDIUM: 10, LOW: 30 },
  people: ['ana'],
  lead_id: null,
};
const setup = {
  me: 'yo',
  areas: [area, { ...area, id: 'pag', name: 'Pagos', topics: ['PAYMENTS'], people: [] }],
  people: [
    { id: 'yo', name: 'Luis Díaz', away_until: null },
    { id: 'ana', name: 'Ana Paz', away_until: null },
  ],
  holidays: [{ day: '2027-07-28', name: 'Fiestas Patrias' }],
  replies: [{ id: 'r1', title: 'Borrar el caché', body: 'Prueba en otra ventana.' }],
};
const counts = { UNASSIGNED: 1, MINE: 0, DUE: 1, ALL: 1 };
const deskPage = () => json({ data: [row()], counts, waiting: 1, meta });

it('un alumno encuentra la ayuda arriba, pregunta, la da por resuelta y la califica', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /support': () => json({ data: [] }),
    'GET /support/help': () =>
      json({
        data: [
          { id: 'h1', title: 'No puedo abrir una actividad', body: 'Puede que haya vencido.' },
          { id: 'h2', title: '¿Dónde veo mis notas?', body: 'En «Mis notas».' },
        ],
      }),
    'GET /support/choices': () => json({ data: { areas: [], courses: [] } }),
    'POST /support': () => json({ data: mine() }, 201),
    'GET /support/q1': () =>
      json({
        data: mine({
          answer_hours: 4,
          messages: [said('1', true, 'Luis Díaz', 'Se queda en blanco')],
        }),
      }),
    'POST /support/q1/solved': () => json({ data: mine({ status: 'SOLVED' }) }),
    'POST /support/q1/rating': () => json({ data: mine({ status: 'SOLVED', rating: 4 }) }),
  };
  open('STUDENT', '/certificados');
  await user.click(await screen.findByRole('link', { name: 'Ayuda' }));
  expect(screen.getByRole('heading', { name: 'Preguntas frecuentes' })).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Hacer una consulta' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Hacer una consulta' }));
  await user.type(dialog.getByLabelText('¿Qué necesitas?'), 'No puedo abrir una actividad');
  // Lo que ya está respondido aparece antes de enviar
  expect(await dialog.findByText('Quizá te sirva:')).toBeTruthy();
  await user.selectOptions(dialog.getByLabelText('De qué trata'), 'Mi cuenta');
  await user.selectOptions(dialog.getByLabelText('Cómo te afecta'), 'No puedo trabajar');
  await user.type(dialog.getByLabelText('Cuéntanos'), 'Se queda en blanco');
  await user.click(dialog.getByRole('button', { name: 'Enviar' }));

  expect(await screen.findByText('Se queda en blanco')).toBeTruthy();
  expect(screen.getByText('Te respondemos en 4 horas hábiles como máximo.')).toBeTruthy();
  expect(location.pathname).toBe('/ayuda/q1');
  expect(sent('POST /support')).toEqual({
    subject: 'No puedo abrir una actividad',
    topic: 'ACCOUNT',
    impact: 'BLOCKED',
    page: '/certificados',
    body: 'Se queda en blanco',
  });
  await user.click(screen.getByRole('button', { name: 'Ya se resolvió' }));
  expect(await screen.findByText('Está resuelta. Si escribes, se abre otra vez.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Ya se resolvió' })).toBeNull();
  await user.click(screen.getByRole('radio', { name: '4 de 5' }));
  await user.click(screen.getByRole('button', { name: 'Calificar' }));
  expect(await screen.findByText('Tu calificación: 4 de 5.')).toBeTruthy();
  expect(sent('POST /support/q1/rating')).toEqual({ rating: 4, rating_note: '' });
});

it('una consulta cerrada ya no admite mensajes', async () => {
  routes = {
    'GET /support/q1': () => json({ data: mine({ status: 'CLOSED', can_write: false }) }),
  };
  open('STUDENT', '/ayuda/q1');
  expect(await screen.findByText(/ya se cerró/)).toBeTruthy();
  expect(screen.queryByLabelText('Agregar algo')).toBeNull();
});

it('el administrador atiende un ticket, deja una nota interna y lo resuelve', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /support/desk': deskPage,
    'GET /support/desk/setup': () => json({ data: setup }),
    'GET /support/desk/q1': () => json({ data: atDesk() }),
    'PUT /support/desk/q1': () => json({ data: atDesk({ priority: 'LOW' }) }),
    'POST /support/desk/q1': () =>
      json({
        data: atDesk({
          messages: [
            { ...said('1', false, 'Eva Rojas', 'Ayuda'), staff: false, internal: false },
            { ...said('2', true, 'Luis Díaz', 'Ojo'), staff: true, internal: true },
          ],
        }),
      }),
  };
  open('COORDINATOR', '/soporte');
  expect(await screen.findByRole('button', { name: 'Sin asignar 1' })).toBeTruthy();
  expect(screen.getByText('Vence en 1 h')).toBeTruthy();
  await user.click(screen.getByRole('link', { name: /No abre el video/ }));
  const view = within(await screen.findByRole('article'));
  await user.selectOptions(await view.findByLabelText('Prioridad'), 'Baja');
  expect(sent('PUT /support/desk/q1')).toEqual({ priority: 'LOW' });
  expect(view.getByText(/la pasó de Pagos a Técnica/)).toBeTruthy();

  await user.click(view.getByRole('button', { name: 'Nota interna' }));
  await user.type(view.getByLabelText('Tu nota'), 'Ojo');
  await user.click(view.getByRole('checkbox', { name: 'Ana Paz' }));
  await user.click(view.getByRole('button', { name: 'Guardar nota' }));
  expect(await view.findByText(/no la ve quien preguntó/)).toBeTruthy();
  expect(sent('POST /support/desk/q1')).toEqual({ body: 'Ojo', internal: true, tell: ['ana'] });

  await user.selectOptions(view.getByLabelText('Respuestas guardadas'), 'Borrar el caché');
  await user.click(view.getByRole('button', { name: 'Enviar y resolver' }));
  await waitFor(() =>
    expect(sent('POST /support/desk/q1')).toEqual({
      body: 'Prueba en otra ventana.',
      internal: false,
      solve: true,
    }),
  );
});

it('cambia quién atiende un área y une dos tickets', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /support/desk': deskPage,
    'GET /support/desk/setup': () => json({ data: setup }),
    'PUT /support/desk/setup/areas/pag': () => json({ data: setup }),
    'GET /support/desk/q1': () => json({ data: atDesk() }),
    'POST /support/desk/q1/merge': () => json({ data: atDesk({ id: 'q2' }) }),
  };
  open('COORDINATOR', '/soporte/q1');
  await user.click(await screen.findByRole('button', { name: 'Áreas y tiempos' }));
  // 10 horas de atención son un día
  expect(screen.getAllByText('1 día')).toHaveLength(2);
  await user.click(screen.getByRole('button', { name: 'Editar Pagos' }));
  await user.click(screen.getByRole('checkbox', { name: 'Ana Paz' }));
  await user.selectOptions(screen.getByLabelText('Quién la dirige'), 'Ana Paz');
  await user.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByRole('dialog', { name: 'Áreas y tiempos' })).toBeTruthy();
  expect(sent('PUT /support/desk/setup/areas/pag')).toMatchObject({
    people: ['ana'],
    lead_id: 'ana',
    topics: ['PAYMENTS'],
  });
  await user.click(screen.getByRole('button', { name: 'Cerrar' }));

  await user.click(screen.getByRole('button', { name: 'Más acciones' }));
  await user.click(screen.getByRole('menuitem', { name: 'Unir con otra' }));
  await user.click(screen.getByRole('button', { name: 'Unir' }));
  await waitFor(() => expect(sent('POST /support/desk/q1/merge')).toEqual({ into: 'q2' }));
});

it.each([
  ['TEACHER', null],
  ['COORDINATOR', ['courses.edit']],
])('%s sin ese permiso no llega a las consultas ni al libro', async (role, permissions) => {
  open(role, '/reclamaciones', permissions);
  await screen.findByRole('navigation', { name: 'Menú principal' });
  await waitFor(() => expect(location.pathname).toBe('/'));
  expect(calls.some((c) => c.key.includes('complaints') || c.key.includes('desk'))).toBe(false);
});

it('cualquiera reclama sin cuenta y se queda con su número', async () => {
  const user = userEvent.setup();
  let answers = 0;
  routes = {
    'POST /complaints': () =>
      ++answers === 1
        ? json({ message: 'x', errors: { address: ['Escribe tu dirección.'] } }, 422)
        : json({ data: sheet() }, 201),
  };
  open(null, '/');
  await user.click(await screen.findByRole('link', { name: 'Libro de Reclamaciones' }));
  await user.click(screen.getByRole('radio', { name: /Queja/ }));
  await user.type(screen.getByLabelText('Nombre completo'), 'Sara Quispe');
  await user.click(screen.getByRole('button', { name: 'Registrar' }));
  expect(await screen.findByText('Escribe tu dirección.')).toBeTruthy();
  await user.type(screen.getByLabelText('Dirección'), 'Av. Los Olivos 123');
  await user.click(screen.getByRole('button', { name: 'Registrar' }));

  expect((await screen.findByRole('status')).textContent).toBe(
    'Registramos tu reclamo LR-2026-0001',
  );
  expect(screen.getByText(/13 de enero de 2999/)).toBeTruthy();
  expect(sent('POST /complaints')).toMatchObject({
    kind: 'GRIEVANCE',
    name: 'Sara Quispe',
    address: 'Av. Los Olivos 123',
  });
});

it('el administrador responde una reclamación y ve cuál se pasó del plazo', async () => {
  const user = userEvent.setup();
  let pending = [sheet({ due_on: '2020-01-13' })];
  routes = {
    'GET /complaints': () => json({ data: pending, waiting: pending.length, meta }),
    'POST /complaints/c1/answer': () => {
      pending = [];
      return json({ data: sheet({ answer: 'Hecho', answered_at: '2026-12-23 16:00:00+00' }) });
    },
  };
  open('COORDINATOR', '/reclamaciones');
  expect(await screen.findByText('El plazo venció el 13 de enero de 2020')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Responder LR-2026-0001' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Responder LR-2026-0001' }));
  await user.type(dialog.getByLabelText('Respuesta'), 'Hoy devolvimos el pago.');
  await user.click(dialog.getByRole('button', { name: 'Enviar respuesta' }));
  expect(await screen.findByText('Respuesta enviada.')).toBeTruthy();
  expect(await screen.findByText('No hay nada por responder.')).toBeTruthy();
  expect(sent('POST /complaints/c1/answer')).toEqual({ answer: 'Hoy devolvimos el pago.' });
});

it('el equipo de NexoSkill atiende a las instituciones', async () => {
  routes = {
    'GET /platform/session': () =>
      json({
        data: { id: 'r', name: 'Rosa', email: 'r@nexoskill.test', permissions: ['support'] },
      }),
    'GET /platform/support': () =>
      json({ data: [row({ who: 'Colegio Uno' })], counts, waiting: 1, meta }),
    'GET /platform/support/setup': () => json({ data: { ...setup, me: 'r' } }),
    'GET /platform/support/clients': () => json({ data: [{ id: 'i1', name: 'Colegio Uno' }] }),
  };
  history.replaceState(null, '', '/soporte');
  render(<PlatformApp />);
  expect(await screen.findByText(/TK-0001 · Colegio Uno/)).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Soporte' }).getAttribute('aria-current')).toBe('page');
  // Su rol solo le deja el soporte: ni las otras páginas, ni el informe
  expect(screen.queryByRole('link', { name: 'Instituciones' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Informe' })).toBeNull();
});

it('el libro de NexoSkill está en el sitio principal', () => {
  expect(placeFor('nexoskill.com', '/libro-de-reclamaciones', 'nexoskill.com').place).toBe(
    'landing',
  );
  expect(placeFor('nexoskill.com', '/uno/libro-de-reclamaciones', 'nexoskill.com')).toEqual({
    place: 'institution',
    base: '/uno',
  });
});
