import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { institutionLeads } from './api';
import { Leads } from './Leads';

const at = '/sales/leads';
const lead = {
  id: 'l1',
  name: 'Ana Paz',
  first_name: 'Ana',
  last_name: 'Paz',
  product: null,
  own: { f1: '2027-03-01' },
  company: 'Minera Sur',
  email: 'ana@ejemplo.test',
  phone: '987654321',
  phone_full: '51987654321',
  interest: null,
  size: null,
  source: 'MANUAL',
  kind: null,
  stage_id: 'nuevo',
  owner_id: 'yo',
  owner: 'Rosa',
  amount: null as string | null,
  close_on: null,
  plan: null,
  tags: [],
  no_contact: false,
  client_id: null,
  trial_until: null,
  at: '2026-12-20T12:00:00+00:00',
  last_at: null,
  next: null,
};
const card = {
  ...lead,
  message: null,
  origin: null,
  ruc: null,
  city: null,
  uses_now: null,
  consented: true,
  lost_reason: null,
  notes: [],
  tasks: [],
  contacts: [],
  proposals: [],
  twins: [],
};
const setup = {
  me: 'yo',
  stages: [{ id: 'nuevo', name: 'Nuevo', kind: 'NEW', chance: 10 }],
  people: [{ id: 'yo', name: 'Rosa' }],
  plans: [],
  interests: [],
  products: [{ id: 'c1', title: 'Álgebra', bundle: false }],
  fields: [{ id: 'f1', name: 'Vence', kind: 'DATE', choices: [], required: false, seen: false }],
  country: 'PE',
  countries: ['PE'],
  tags: [],
  views: [],
  summary: { today: 0, open: '0', expected: null, one_of: null },
};

let routes: Record<string, unknown>;
let sent: { key: string; query: string; body: unknown }[];
const body = (key: string) => sent.findLast((s) => s.key === key)?.body;

beforeEach(() => {
  sent = [];
  localStorage.clear();
  history.replaceState(null, '', '/ventas/prospectos');
  routes = {
    [`GET ${at}/setup`]: { data: setup },
    [`GET ${at}/board`]: { data: [{ id: 'nuevo', count: 0, amount: '0', data: [] }] },
    [`GET ${at}/l1`]: { data: card },
    [`GET ${at}`]: { data: [lead], meta: { total: 1, page: 1, pages: 1 } },
  };
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const [path = '', query = ''] = url.replace('/api/v1', '').split('?');
    const key = `${init.method ?? 'GET'} ${path}`;
    sent.push({
      key,
      query: decodeURIComponent(query),
      body: typeof init.body === 'string' ? JSON.parse(init.body) : null,
    });
    const answer = routes[key];
    if (answer === undefined) return Promise.reject(new Error(`Sin respuesta: ${key}`));
    return Promise.resolve(new Response(JSON.stringify(answer)));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const open = () => render(<Leads api={institutionLeads} whose="institution" title={null} />);

it('crea un curso sin perder lo escrito, y al primer interesado le señala lo que falta', async () => {
  open();
  await screen.findByRole('region', { name: 'Nuevo' });
  await userEvent.click(screen.getByRole('button', { name: 'Nuevo interesado' }));
  await userEvent.type(screen.getByRole('textbox', { name: 'Nombres' }), 'Ana');
  await userEvent.selectOptions(
    screen.getByLabelText('Qué le interesa'),
    'Otro: algo que todavía no ofrecemos',
  );
  await userEvent.type(screen.getByLabelText('¿Qué está buscando?'), 'Excel');
  await userEvent.click(screen.getByRole('button', { name: 'Crear curso' }));
  const small = screen.getByRole('dialog', { name: 'Crear curso' });
  expect(within(small).getByLabelText('Nombre del curso')).toHaveValue('Excel');
  routes['POST /courses'] = { data: { id: 'c2', title: 'Excel', sections: [] } };
  await userEvent.click(within(small).getByRole('button', { name: 'Crear curso' }));
  await waitFor(() => expect(screen.getByLabelText('Qué le interesa')).toHaveValue('c2'));
  expect(sent.some((s) => s.key === `POST ${at}`)).toBe(false);
  expect(screen.getByRole('textbox', { name: 'Nombres' })).toHaveValue('Ana');

  routes[`POST ${at}`] = { data: card };
  await userEvent.type(screen.getByLabelText('Correo'), 'ana@ejemplo.test');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  const strip = await screen.findByRole('note');
  expect(body(`POST ${at}`)).toMatchObject({ name: 'Ana', product: 'c2' });
  await userEvent.click(within(strip).getByRole('button', { name: 'Poner el monto' }));
  expect(screen.getByLabelText(/^Monto/)).toHaveFocus();
  // Con el monto puesto quedan los otros dos
  await userEvent.type(screen.getByLabelText(/^Monto/), '500');
  routes[`PUT ${at}/l1`] = { data: { ...card, amount: '500.00' } };
  await userEvent.click(screen.getByRole('button', { name: 'Guardar datos' }));
  await waitFor(() =>
    expect(within(strip).queryByRole('button', { name: 'Poner el monto' })).toBeNull(),
  );
  await userEvent.click(within(strip).getByRole('button', { name: 'Cierre esperado' }));
  expect(screen.getByLabelText('Cierre esperado')).toHaveFocus();
  await userEvent.click(within(strip).getByRole('button', { name: 'Cerrar este aviso' }));
  expect(screen.queryByRole('note')).toBeNull();
});

it('el filtro por país sale cuando hay más de uno, y un dato propio puede ser una columna', async () => {
  open();
  await screen.findByRole('region', { name: 'Nuevo' });
  expect(screen.queryByLabelText('País')).toBeNull();
  cleanup();
  routes[`GET ${at}/setup`] = { data: { ...setup, countries: ['PE', 'CO'] } };
  open();
  await userEvent.selectOptions(await screen.findByLabelText('País'), 'Colombia');
  await waitFor(() =>
    expect(sent.findLast((s) => s.key === `GET ${at}/board`)?.query).toContain('country=CO'),
  );
  await userEvent.click(screen.getByRole('button', { name: 'Lista' }));
  const table = await screen.findByRole('table');
  await userEvent.click(screen.getByRole('button', { name: 'Columnas' }));
  await userEvent.click(screen.getByRole('checkbox', { name: 'Vence' }));
  await userEvent.click(screen.getByRole('checkbox', { name: 'Empresa' }));
  expect(within(table).getByRole('columnheader', { name: 'Vence' })).toBeInTheDocument();
  expect(within(table).getByText('Minera Sur')).toBeInTheDocument();
  expect(within(table).getByText(/marzo de 2027/)).toBeInTheDocument();
});

it('al importar dice qué más se puede traer, con los datos propios', async () => {
  open();
  await screen.findByRole('region', { name: 'Nuevo' });
  await userEvent.click(screen.getByRole('button', { name: 'Importar' }));
  expect(screen.getByText(/Apellidos, Qué le interesa, Empresa.*Vence/)).toBeVisible();
});
