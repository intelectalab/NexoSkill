import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { InstitutionPage } from '../institution/InstitutionPage';
import { placeFor } from '../place';
import { PlatformApp } from '../platform/PlatformApp';
import { PlatformBookPage } from './Book';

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

it('un alumno encuentra la ayuda arriba, pregunta y ve su consulta', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /support': () => json({ data: [] }),
    'POST /support': () => json({ data: { ...ticket(), messages: [] } }, 201),
    'GET /support/q1': () =>
      json({
        data: { ...ticket(), messages: [said('1', true, 'Luis Díaz', 'Se queda en blanco')] },
      }),
    'POST /support/q1/solved': () =>
      json({ data: { ...ticket({ status: 'CLOSED' }), messages: [] } }),
  };
  open('STUDENT', '/certificados');
  await user.click(await screen.findByRole('link', { name: 'Ayuda' }));
  expect(screen.getByRole('heading', { name: 'Preguntas frecuentes' })).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Hacer una consulta' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Hacer una consulta' }));
  await user.type(dialog.getByLabelText('Asunto'), 'No abre el video');
  await user.selectOptions(dialog.getByLabelText('De qué trata'), 'Mi cuenta');
  await user.type(dialog.getByLabelText('Qué pasa'), 'Se queda en blanco');
  await user.click(dialog.getByRole('button', { name: 'Enviar' }));

  expect(await screen.findByText('Se queda en blanco')).toBeTruthy();
  expect(location.pathname).toBe('/ayuda/q1');
  expect(sent('POST /support')).toEqual({
    subject: 'No abre el video',
    topic: 'ACCOUNT',
    body: 'Se queda en blanco',
  });
  await user.click(screen.getByRole('button', { name: 'Ya se resolvió' }));
  expect(await screen.findByText('Está cerrada. Si escribes, se abre otra vez.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Ya se resolvió' })).toBeNull();
});

it('el administrador atiende una consulta', async () => {
  const user = userEvent.setup();
  const who = 'Eva Rojas';
  routes = {
    'GET /support/desk': () => json({ data: [{ ...ticket(), who }], waiting: 1, meta }),
    'GET /support/desk/q1': () =>
      json({ data: { ...ticket(), who, messages: [said('1', false, who, 'Ayuda')] } }),
    'PUT /support/desk/q1': () =>
      json({ data: { ...ticket({ priority: 'LOW' }), who, messages: [] } }),
    'POST /support/desk/q1': () =>
      json({
        data: {
          ...ticket({ status: 'ANSWERED' }),
          who,
          messages: [said('2', true, 'yo', 'Listo')],
        },
      }),
  };
  open('COORDINATOR', '/soporte');
  expect(await screen.findByRole('button', { name: 'Esperan respuesta (1)' })).toBeTruthy();
  expect(screen.getByText('Prioridad alta')).toBeTruthy();
  await user.click(screen.getByRole('link', { name: /No abre el video/ }));
  await user.selectOptions(await screen.findByLabelText('Prioridad'), 'Baja');
  expect(sent('PUT /support/desk/q1')).toEqual({ priority: 'LOW' });
  await user.type(screen.getByLabelText('Tu respuesta'), 'Listo');
  await user.click(screen.getByRole('button', { name: 'Responder' }));
  expect(await screen.findByText('Respondida')).toBeTruthy();
  expect(sent('POST /support/desk/q1')).toEqual({ body: 'Listo' });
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
    'GET /platform/session': () => json({ data: { name: 'Rosa', email: 'r@nexoskill.test' } }),
    'GET /platform/support': () =>
      json({ data: [{ ...ticket(), who: 'Colegio Uno' }], waiting: 1, meta }),
  };
  history.replaceState(null, '', '/soporte');
  render(<PlatformApp />);
  expect(await screen.findByText('Colegio Uno')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Soporte' }).getAttribute('aria-current')).toBe('page');
  expect(
    screen.getByRole('link', { name: 'Instituciones' }).getAttribute('aria-current'),
  ).toBeNull();
});

it('el libro de NexoSkill está en el sitio principal', () => {
  expect(placeFor('nexoskill.com', '/libro-de-reclamaciones', 'nexoskill.com').place).toBe('book');
  expect(placeFor('nexoskill.com', '/uno/libro-de-reclamaciones', 'nexoskill.com')).toEqual({
    place: 'institution',
    base: '/uno',
  });
  render(<PlatformBookPage />);
  expect(screen.getByText(/Para quien contrató NexoSkill/)).toBeTruthy();
});
