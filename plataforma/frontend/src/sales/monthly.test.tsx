import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { InstitutionPage } from '../institution/InstitutionPage';
import { menuOf } from '../institution/menus';
import { PLAIN } from '../template';

let routes: Record<string, unknown>;
let sent: { key: string; body: unknown }[];

const open = (role: string, level: string, path: string) => {
  history.replaceState(null, '', path);
  routes['GET /institution'] = {
    data: { name: 'Uno', brand_color: '#0b6f5a', level, logo: null, template: PLAIN },
  };
  routes['GET /session'] = {
    data: { id: 'yo', first_name: 'Ana', last_name: 'D', email: null, role, permissions: null },
  };
  render(<InstitutionPage />);
};
const fee = {
  is_on: true,
  name: 'Pensión',
  amount: '350.00',
  due_day: 5,
  grace_days: 7,
  pauses: false,
};
const charge = {
  id: 'c1',
  month: '2027-03-01',
  name: 'Pensión',
  amount: '350.00',
  due_on: '2027-03-05',
  extended_to: null,
  state: 'LATE',
  paid_at: null,
  method: null,
  checking: false,
  student_id: 's1',
  who: 'Luis Quispe',
  payers: ['Rosa Quispe'],
  last: { at: '2027-02-03 15:00:00+00', method: 'YAPE' },
};
const page = {
  payer: 'FAMILY',
  may_pause: false,
  fee: null as unknown,
  instructions: null,
  first_on: null,
  numbers: { month: '2027-03-01', paid: 1, total: 2, collected: '350.00', owed: '350.00' },
  data: [] as unknown[],
  meta: { total: 0, page: 1, pages: 1 },
};
const paid = { ...charge, id: 'c0', month: '2027-02-01', state: 'PAID', method: 'YAPE' };

beforeEach(() => {
  sent = [];
  routes = { 'GET /sales/online': { data: null } };
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
    const [path] = url.replace(/^.*\/api\/v1/, '').split('?');
    const key = `${init.method ?? 'GET'} ${path ?? ''}`;
    if (init.method && init.method !== 'GET')
      sent.push({ key, body: init.body ? JSON.parse(init.body as string) : null });
    const body = routes[key] ?? { data: [], meta: { total: 0, page: 1, pages: 1 } };
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const paths = (
  role: 'STUDENT' | 'PARENT' | 'COORDINATOR',
  level: 'SCHOOL' | 'HIGHER' | 'ACADEMY',
) => menuOf({ role, permissions: undefined }, { ...PLAIN, level }).map((i) => i.path);

it('cada quien ve los pagos donde le toca pagarlos', () => {
  expect(paths('PARENT', 'SCHOOL')).toContain('/pagos');
  expect(paths('STUDENT', 'SCHOOL')).not.toContain('/pagos');
  expect(paths('STUDENT', 'HIGHER')).toContain('/pagos');
  expect(paths('STUDENT', 'ACADEMY')).not.toContain('/pagos');
  // Un colegio no vende cursos y aun así cobra la pensión
  expect(paths('COORDINATOR', 'SCHOOL')).toContain('/ventas/mensualidades');
  expect(paths('COORDINATOR', 'SCHOOL')).not.toContain('/ventas');
  expect(paths('COORDINATOR', 'ACADEMY')).not.toContain('/ventas/mensualidades');
});

it('no propone ningún monto, y al encenderlo manda lo que escribió la institución', async () => {
  routes['GET /sales/monthly'] = page;
  routes['PUT /sales/monthly'] = { ...page, fee };
  open('COORDINATOR', 'SCHOOL', '/ventas/mensualidades');
  await userEvent.click(await screen.findByRole('switch', { name: 'Cobrar cada mes' }));
  expect(screen.getByLabelText('Monto (S/)')).toHaveValue('');
  expect(screen.queryByRole('switch', { name: /Pausar/ })).toBeNull();
  expect(screen.getByText(/no se corta por deuda/)).toBeVisible();
  await userEvent.type(screen.getByLabelText(/Nombre del cobro/), 'Pensión');
  await userEvent.type(screen.getByLabelText('Monto (S/)'), '350,50');
  await userEvent.type(screen.getByLabelText(/Vence el día/), '5');
  await userEvent.type(screen.getByLabelText(/Días de espera/), '7');
  await userEvent.click(screen.getByRole('button', { name: 'Empezar a cobrar' }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toEqual({
    key: 'PUT /sales/monthly',
    body: {
      is_on: true,
      name: 'Pensión',
      amount: '350.50',
      due_day: '5',
      grace_days: '7',
      pauses: false,
    },
  });
});

it('se ve quién paga, y se registra un pago o se da más plazo', async () => {
  routes['GET /sales/monthly'] = { ...page, fee, data: [charge] };
  open('COORDINATOR', 'SCHOOL', '/ventas/mensualidades');
  const row = (await screen.findByText('Paga Rosa Quispe')).closest('tr') as HTMLElement;
  expect(within(row).getByText('Vencida')).toBeVisible();
  expect(screen.getByText('1 de 2')).toBeVisible();
  await userEvent.click(within(row).getByRole('button', { name: /^Dar 7 días más/ }));
  await waitFor(() => expect(sent[0]?.key).toBe('POST /sales/monthly/c1/extend'));
  await userEvent.click(await screen.findByRole('button', { name: /^Registrar pago: Luis/ }));
  const dialog = screen.getByRole('dialog', { name: 'Registrar pago' });
  await userEvent.selectOptions(within(dialog).getByRole('combobox'), 'YAPE');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Registrar pago' }));
  await waitFor(() =>
    expect(sent[1]).toEqual({
      key: 'POST /sales/monthly/c1/pay',
      body: { method: 'YAPE', reference: '' },
    }),
  );
});

it('la familia ve el mes, paga en una página aparte y conserva su historial', async () => {
  routes['GET /family'] = {
    data: {
      children: [{ id: 's1', first_name: 'Luis', last_name: 'Quispe', relationship: 'MADRE' }],
      waiting: 0,
    },
  };
  routes['GET /family/s1/monthly'] = {
    data: { on: true, instructions: null, due: [{ ...charge, online: true }], history: [paid] },
  };
  open('PARENT', 'SCHOOL', '/pagos');
  expect(await screen.findByText('Pensión de marzo')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Pagar ahora' })).toHaveAttribute(
    'href',
    '/pagos/pagar/c1?de=s1',
  );
  expect(screen.getByText('Pensión de febrero')).toBeVisible();
  // Se paga en línea: no hace falta decir a dónde transferir
  expect(screen.queryByText('Cómo pagar')).toBeNull();
});

it('un estudiante en pausa sabe por qué y dónde pagar', async () => {
  routes['GET /monthly'] = {
    data: {
      on: true,
      instructions: 'Yape al 999 888 777',
      due: [{ ...charge, name: 'Mensualidad', state: 'PAUSED', online: false }],
      history: [],
    },
  };
  open('STUDENT', 'HIGHER', '/pagos');
  expect(await screen.findByText(/Tu acceso a los cursos está en pausa/)).toBeVisible();
  expect(screen.getByText('Yape al 999 888 777')).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Pagar ahora' })).toBeNull();
});
