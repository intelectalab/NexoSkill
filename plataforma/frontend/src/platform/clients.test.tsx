import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { dayOf } from '../dates';
import type { ClientCard } from './clientsApi';
import { PlatformApp } from './PlatformApp';

const json = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status });
const inDays = (n: number) => dayOf(new Date(Date.now() + n * 86_400_000));
const card = (more: Partial<ClientCard> = {}): ClientCard => ({
  id: 'c1',
  name: 'Colegio Uno',
  suspended: false,
  last_seen_at: null,
  plan: {
    id: 'p',
    name: 'Profesional',
    state: 'ACTIVE',
    trial: false,
    price: 590,
    period: 'MONTH',
    started_on: inDays(-20),
    ends_on: inDays(10),
    next_on: null,
    next_note: null,
  },
  students: { used: 200, limit: 400 },
  storage_mb: { used: 10, limit: null },
  created_at: '2026-01-01T00:00:00Z',
  level: 'SCHOOL',
  owner_id: null,
  owner: null,
  tags: [],
  seen: 60,
  talked_at: new Date().toISOString(),
  tickets: 0,
  next: null,
  health: 'WATCH',
  reasons: ['LOW_USE'],
  url: 'https://uno.nexoskill.test',
  people: [{ id: 'rosa', name: 'Rosa' }],
  administrators: [{ name: 'Elva Ríos', email: 'elva@uno.test' }],
  contacts: [],
  tasks: [{ id: 't1', title: 'Llamar', on: inDays(-1), time: null, done: false }],
  support: null,
  notes: [],
  ...more,
});
let permissions: string[];
let routes: Record<string, () => Response>;
const calls: { key: string; body: unknown }[] = [];

beforeEach(() => {
  calls.length = 0;
  permissions = ['leads'];
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace(/^\/api\/v1(\/platform)?/, '').split('?')[0] ?? ''}`;
    calls.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : null });
    const route =
      key === 'GET /session'
        ? () => json({ id: 'rosa', name: 'Rosa', email: 'r@n.test', permissions })
        : routes[key];
    return route ? Promise.resolve(route()) : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('la lista dice cómo está cada cliente y se filtra por su salud', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /crm/clients': () =>
      json([card(), card({ id: 'c2', name: 'Academia Dos', health: 'GOOD', reasons: [] })]),
  };
  history.replaceState(null, '', '/clientes');
  render(<PlatformApp />);
  expect(await screen.findByText('Solo 30 % de sus alumnos entró este mes')).toBeInTheDocument();
  expect(screen.getByText('Todo en orden')).toBeInTheDocument();
  expect(screen.getByText('S/ 1,180')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /^Atención 1/ }));
  expect(screen.queryByText('Academia Dos')).toBeNull();
  // Sin permiso para crear aulas no hay botón
  expect(screen.queryByRole('button', { name: 'Nuevo cliente' })).toBeNull();
});

it('en su ficha se marca una tarea, se anota una llamada y se le escribe', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /crm/clients/c1': () => json(card()),
    'PUT /crm/clients/c1/tasks/t1': () => json(card({ tasks: [] })),
    'POST /crm/clients/c1/notes': () => json(card()),
    'POST /crm/clients/c1/mail': () => json(card()),
    'PUT /crm/clients/c1': () => json(card({ tags: ['Provincia'] })),
  };
  history.replaceState(null, '', '/clientes/c1');
  render(<PlatformApp />);
  await user.click(await screen.findByRole('checkbox', { name: 'Marcar como hecha: Llamar' }));
  expect(calls.at(-1)?.body).toEqual({ done: true });
  await user.click(await screen.findByRole('button', { name: 'Provincia' }));
  expect(calls.at(-1)?.body).toEqual({ owner_id: null, tags: ['Provincia'] });
  // Quien no ve los planes ni atiende Soporte no tiene esas pestañas
  expect(screen.queryByRole('button', { name: 'Plan y pagos' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Soporte' })).toBeNull();

  await user.click(screen.getByRole('button', { name: 'Actividad' }));
  await user.type(screen.getByLabelText('Qué pasó'), 'Todo bien');
  await user.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(calls.at(-1)?.body).toEqual({ kind: 'CALL', body: 'Todo bien' });

  await user.click(screen.getByRole('button', { name: 'Escribir' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Escribir a Colegio Uno' }));
  expect(dialog.getByLabelText<HTMLTextAreaElement>('Mensaje').value).toContain(
    'Hola, Elva.\n\nEste mes entró el 30 %',
  );
  await user.selectOptions(dialog.getByLabelText('Plantilla'), 'Renovación');
  expect(dialog.getByLabelText('Asunto')).toHaveValue('Tu plan se renueva pronto');
  await user.click(dialog.getByRole('button', { name: 'Enviar correo' }));
  expect(await screen.findByText('Enviado. Quedó en su historial.')).toBeInTheDocument();
  expect(calls.at(-1)?.body).toMatchObject({ to: 'elva@uno.test' });
});

it('las tareas de prospectos y clientes van juntas, por cuándo tocan', async () => {
  const user = userEvent.setup();
  const task = { time: null, done: false };
  routes = {
    'GET /crm/tasks': () =>
      json([
        { ...task, id: 'a', title: 'Cobrar', on: inDays(-2), whose: 'CLIENT', of: card() },
        {
          ...task,
          id: 'b',
          title: 'Enviar propuesta',
          on: inDays(0),
          whose: 'LEAD',
          of: { id: 'l1', name: 'Colegio Tres' },
        },
      ]),
    'GET /crm/clients': () => json([card()]),
    'PUT /leads/l1/tasks/b': () => json({}),
  };
  history.replaceState(null, '', '/tareas');
  render(<PlatformApp />);
  expect(await screen.findByRole('heading', { name: 'Vencidas 1' })).toBeInTheDocument();
  await user.click(screen.getByRole('checkbox', { name: 'Marcar como hecha: Enviar propuesta' }));
  await waitFor(() => expect(calls.some((c) => c.key === 'PUT /leads/l1/tasks/b')).toBe(true));
  await user.click(screen.getByRole('button', { name: 'Prospectos' }));
  expect(screen.queryByText('Cobrar')).toBeNull();
});

it('las renovaciones suman solo lo que se paga', async () => {
  const trial = card({ id: 'c2', name: 'Nido Dos', health: 'RISK' });
  if (trial.plan) trial.plan = { ...trial.plan, trial: true, price: 0, ends_on: inDays(1) };
  const later = card({ id: 'c3', name: 'Colegio Lejano' });
  if (later.plan) later.plan = { ...later.plan, ends_on: inDays(90) };
  routes = { 'GET /crm/clients': () => json([card(), trial, later]) };
  history.replaceState(null, '', '/renovaciones');
  render(<PlatformApp />);
  expect(await screen.findByRole('heading', { name: 'Próximos 30 días' })).toBeInTheDocument();
  expect(screen.getAllByText('S/ 590')).toHaveLength(3);
  expect(screen.getByText(/mañana/)).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Más adelante' })).toBeInTheDocument();
});

it('el panel muestra solo lo que ve su rol, y el menú se agrupa', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /dashboard': () =>
      json({
        clients: null,
        money: null,
        support: null,
        sales: { open: 2, amount: 900, late: 1, stages: [{ name: 'Nuevo', count: 2 }] },
      }),
  };
  history.replaceState(null, '', '/');
  render(<PlatformApp />);
  expect(await screen.findByText('Ventas en curso')).toBeInTheDocument();
  expect(screen.getByText('tarea vencida')).toBeInTheDocument();
  expect(screen.queryByText('Ingreso mensual')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Sitio web' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Clientes y ventas' }));
  expect(screen.getByRole('link', { name: 'Renovaciones' })).toBeInTheDocument();
});

it('con Ctrl K el equipo encuentra a un cliente, y «Crear» abre el formulario de cada cosa', async () => {
  const user = userEvent.setup();
  permissions = ['leads', 'institutions.edit', 'plans'];
  routes = {
    'GET /crm/clients': () => json([card(), card({ id: 'c2', name: 'Academia Óptima' })]),
    'GET /crm/clients/c2': () => json(card({ id: 'c2', name: 'Academia Óptima' })),
    'GET /plan-coupons': () => json([]),
  };
  history.replaceState(null, '', '/estado');
  render(<PlatformApp />);
  await screen.findByRole('button', { name: /Buscar o ir a/ });
  await user.keyboard('{Control>}k{/Control}');
  const box = await screen.findByRole('combobox');
  await user.type(box, 'optima');
  expect(await screen.findByRole('option', { name: /Academia Óptima/ })).toBeInTheDocument();
  await user.keyboard('{Enter}');
  expect(location.pathname).toBe('/clientes/c2');

  await user.click(screen.getByRole('button', { name: 'Crear' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Crear' }));
  // Sin permiso para el sitio web no se ofrece
  expect(dialog.queryByRole('button', { name: 'Novedad' })).toBeNull();
  await user.click(dialog.getByRole('button', { name: 'Cliente' }));
  expect(location.pathname).toBe('/clientes');
  expect(await screen.findByRole('dialog')).toBeInTheDocument();
  await user.keyboard('{Escape}');

  // Desde una pantalla que también se abre así, el aviso llega a la nueva
  cleanup();
  history.replaceState(null, '', '/clientes');
  render(<PlatformApp />);
  await user.click(await screen.findByRole('button', { name: 'Crear' }));
  await user.click(screen.getByRole('button', { name: 'Cupón de planes' }));
  expect(location.pathname).toBe('/cupones');
  expect(await screen.findByRole('dialog')).toBeInTheDocument();
});
