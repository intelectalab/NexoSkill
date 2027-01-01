import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Dues } from './Dues';
import { Orders } from './Orders';

const order = (more = {}) => ({
  id: 'o1',
  number: 7,
  total: '120.50',
  amount: '120.50',
  status: 'PAID',
  method: 'CASH',
  reference: '445566',
  receipt: null,
  reason: null,
  at: '2027-01-10T15:00:00Z',
  paid_at: '2027-01-12T15:00:00Z',
  bundle: null,
  coupon: 'VERANO',
  discount: '10.00',
  plan_id: 'p1',
  subscription_id: null,
  part: 2,
  parts: 3,
  due_on: '2027-02-10',
  late: false,
  checking: false,
  kind: 'NORMAL',
  opens: ['Módulo 2'],
  together: null,
  items: [{ course_id: 'c1', title: 'Álgebra', price: '120.50' }],
  who: 'Luis Quispe',
  by: 'Rosa Caja',
  ...more,
});
const sales = (data: unknown[], total = data.length) => ({
  data,
  waiting: 0,
  sum: { total: '4300.00', count: total },
  month: { total: '300.00', count: 2 },
  late: { total: '66.66', count: 1 },
  meta: { total, page: 1, pages: Math.max(1, Math.ceil(total / 25)) },
});

let answers: Record<string, unknown>;
let asked: string[];
const last = (path: string) =>
  new URLSearchParams(
    asked
      .filter((u) => u.startsWith(`${path}?`))
      .at(-1)
      ?.split('?')[1],
  );

beforeEach(() => {
  asked = [];
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  answers = {
    '/sales': sales([order()], 437),
    '/sales/filters': {
      data: {
        courses: [{ id: 'c1', title: 'Álgebra' }],
        people: [{ id: 'u1', name: 'Rosa Caja' }],
      },
    },
  };
  vi.stubGlobal('fetch', (url: string) => {
    const path = url.replace('/api/v1', '');
    asked.push(path);
    return Promise.resolve(new Response(JSON.stringify(answers[path.split('?')[0] ?? ''])));
  });
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  vi.unstubAllGlobals();
});

it('la tabla reparte en columnas todo lo que traía la tarjeta, y dice el total', async () => {
  render(<Orders />);
  await userEvent.click(await screen.findByRole('button', { name: 'Pagadas' }));
  const table = await screen.findByRole('table', { name: 'Ventas y pagos' });
  expect(screen.getByText(/437 ventas · S\/ 4,?300/)).toBeVisible();
  for (const said of [
    'Luis Quispe',
    'Orden 7',
    'Álgebra',
    /Cuota 2 de 3/,
    /Módulo 2/,
    /VERANO/,
    /Efectivo, operación 445566/,
    'Pagada',
  ])
    expect(within(table).getByText(said)).toBeVisible();
  expect(within(table).queryByText('Rosa Caja')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Columnas' }));
  await userEvent.click(screen.getByRole('checkbox', { name: 'Quién registró' }));
  expect(within(table).getByText('Rosa Caja')).toBeVisible();
  expect(JSON.parse(localStorage.getItem('nexoskill.ventas.columnas') ?? '')).toContain('by');
});

it('ordena en el servidor, y otra vez al revés', async () => {
  render(<Orders />);
  await userEvent.click(await screen.findByRole('button', { name: 'Ordenar por monto' }));
  await waitFor(() => expect(last('/sales').get('sort')).toBe('amount'));
  expect(last('/sales').get('down')).toBeNull();
  await userEvent.click(await screen.findByRole('button', { name: 'Ordenar por monto' }));
  await waitFor(() => expect(last('/sales').get('down')).toBe('1'));
  expect(screen.getByRole('button', { name: 'Ordenar por monto' }).closest('th')).toHaveAttribute(
    'aria-sort',
    'descending',
  );
});

it('los filtros van a la lista, al resumen y al Excel, dicen qué fecha cuentan y se recuerdan', async () => {
  const { unmount } = render(<Orders />);
  await userEvent.click(await screen.findByRole('button', { name: 'Pagadas' }));
  expect(await screen.findByText('Cobrado en los últimos 30 días')).toBeVisible();
  await userEvent.selectOptions(screen.getByLabelText('Cómo pagó'), 'CASH');
  await userEvent.click(screen.getByText('Más filtros'));
  await userEvent.type(screen.getByLabelText('Cobradas desde'), '2027-01-01');
  await userEvent.selectOptions(screen.getByLabelText('Quién registró'), 'u1');
  await waitFor(() =>
    expect(Object.fromEntries(last('/sales'))).toEqual({
      page: '1',
      status: 'PAID',
      method: 'CASH',
      from: '2027-01-01',
      by: 'u1',
    }),
  );
  expect(await screen.findByText('Cobrado, con estos filtros')).toBeVisible();
  expect(screen.queryByText('Cuotas vencidas')).toBeNull();
  expect(screen.getByText('437 ventas, por día de cobro')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Descargar para Excel' })).toHaveAttribute(
    'href',
    '/api/v1/sales/export?status=PAID&method=CASH&from=2027-01-01&by=u1',
  );
  await userEvent.selectOptions(screen.getByLabelText('Contar por'), 'CREATED');
  expect(await screen.findByText('437 ventas, por día de registro')).toBeVisible();
  expect(screen.getByLabelText('Registradas desde')).toHaveValue('2027-01-01');

  unmount();
  render(<Orders />);
  expect(screen.getByLabelText('Registradas desde')).toHaveValue('2027-01-01');
  await userEvent.click(await screen.findByRole('button', { name: 'Quitar filtros' }));
  await waitFor(() =>
    expect(Object.fromEntries(last('/sales'))).toEqual({ page: '1', status: 'REVIEW' }),
  );
  expect(screen.getByLabelText('Registradas desde')).toHaveValue('');
});

it('en el teléfono, el renglón se abre con el resto y sus botones', async () => {
  render(<Orders />);
  await userEvent.click(await screen.findByRole('button', { name: 'Pagadas' }));
  const toggle = await screen.findByRole('button', { name: 'Ver todo de Luis Quispe, orden 7' });
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getAllByRole('button', { name: /^Anular/ })).toHaveLength(1);
  await userEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  // También lo que en la computadora se dejó fuera
  expect(within(screen.getByRole('table')).getByText('Rosa Caja')).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: /^Anular/ })).toHaveLength(2);
});

it('lo que todavía no se paga no ofrece filtrar por medio de pago', async () => {
  render(<Orders />);
  await userEvent.selectOptions(await screen.findByLabelText('Cómo pagó'), 'CASH');
  await userEvent.click(screen.getByRole('button', { name: 'Sin pagar' }));
  await waitFor(() => expect(last('/sales').get('status')).toBe('PENDING'));
  expect(last('/sales').get('method')).toBeNull();
  expect(screen.queryByLabelText('Cómo pagó')).toBeNull();
});

it('las cuotas por cobrar se filtran, se ordenan y se descargan igual', async () => {
  answers['/sales/receivables'] = {
    data: [
      {
        id: 'd1',
        company: false,
        company_id: null,
        student_id: 's1',
        who: 'Eva Rojas',
        title: 'Álgebra',
        kind: 'NORMAL',
        part: 2,
        parts: 3,
        total: '50.00',
        due_on: '2027-01-10',
        status: 'PENDING',
        late_days: 4,
        paid_at: null,
        reminded: false,
        can_drop: true,
      },
    ],
    numbers: { late: '50.00', due: '0.00', owing: 1 },
    sum: { total: '50.00', count: 1 },
    rule: 'NO_CUT',
    meta: { total: 1, page: 1, pages: 1 },
  };
  render(<Dues people="/personas" />);
  expect(await screen.findByText(/^1 cuota · S\/ 50/)).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Ordenar por importe' }));
  await waitFor(() => expect(last('/sales/receivables').get('sort')).toBe('total'));
  await userEvent.selectOptions(screen.getByLabelText('Quién debe'), 'PERSON');
  await waitFor(() => expect(last('/sales/receivables').get('who')).toBe('PERSON'));
  expect(screen.getByRole('link', { name: 'Descargar para Excel' })).toHaveAttribute(
    'href',
    '/api/v1/sales/receivables/export?show=LATE&who=PERSON&sort=total',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }));
  await waitFor(() =>
    expect(Object.fromEntries(last('/sales/receivables'))).toEqual({ page: '1', show: 'LATE' }),
  );
});
