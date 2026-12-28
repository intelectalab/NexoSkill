import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { ImportStudents } from '../institution/people/ImportStudents';
import { Clients } from '../platform/Clients';
import { Money } from '../platform/Money';
import { Plans } from '../platform/Plans';
import { PlanBox } from './PlanBox';
import { PlanPage } from './PlanPage';
import type { MyPlan } from './api';

const mine: MyPlan = {
  name: 'Profesional',
  state: 'ACTIVE',
  trial: false,
  price: 590,
  period: 'MONTH',
  ends_on: '2027-01-20',
  closes_on: '2027-03-07',
  usage: [
    { key: 'STUDENTS', name: 'Alumnos', used: 352, limit: 400 },
    { key: 'STORAGE_MB', name: 'Espacio', used: 512, limit: 2048 },
    { key: 'COURSES', name: 'Cursos', used: 3, limit: null },
  ],
  thanks: [{ key: 'STORAGE_MB', name: 'Espacio', limit: 2048, until: null }],
  amounts: [],
  features: [
    { key: 'MOCKS', name: 'Simulacros', on: true },
    { key: 'MOODLE', name: 'Conexión con Moodle', on: false },
  ],
  next: { on: '2027-02-01', note: 'Ajustamos los planes.', changes: ['Alumnos: de 400 a 300'] },
  payments: [],
  plans: [
    {
      id: 'b',
      name: 'Business',
      price_month: 1190,
      price_year: null,
      trial_days: null,
      limits: {},
    },
  ],
};

let answers: Record<string, (body: unknown) => [number, unknown]>;
const calls: [string, unknown][] = [];

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  calls.length = 0;
  answers = {};
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace(/^.*\/api\/v1/, '')}`;
    const body: unknown =
      typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : init.body;
    calls.push([key, body]);
    const [status, data] = answers[key]?.(body) ?? [404, {}];
    return Promise.resolve(new Response(status === 204 ? null : JSON.stringify(data), { status }));
  });
});
afterEach(cleanup);

it('dice cuánto se usa, avisa cerca del límite y muestra el cambio que viene', async () => {
  answers['GET /institution/plan'] = () => [200, { data: mine }];
  render(<PlanPage />);
  expect(await screen.findByText('352 de 400')).toBeTruthy();
  expect(screen.getAllByText('Cerca del límite')).toHaveLength(1);
  expect(screen.getByText('512 MB de 2 GB')).toBeTruthy();
  expect(screen.getByText('3, sin límite')).toBeTruthy();
  expect(screen.getByText('Alumnos: de 400 a 300')).toBeTruthy();
  expect(screen.getByText('Espacio: 2 GB.')).toBeTruthy();
});

it('pedir otro plan manda el elegido y lo confirma', async () => {
  answers['GET /institution/plan'] = () => [200, { data: mine }];
  answers['POST /institution/plan/request'] = () => [202, {}];
  render(<PlanPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Quiero cambiar de plan' }));
  fireEvent.change(screen.getByLabelText('Código de descuento (opcional)'), {
    target: { value: 'marzo20' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  await screen.findByText(/Recibimos tu pedido/);
  expect(calls.at(-1)).toEqual([
    'POST /institution/plan/request',
    { plan: 'Business', message: '', coupon: 'marzo20' },
  ]);
});

it('en el panel salen las tres cosas de las que queda menos, y cómo ver el resto', () => {
  render(
    <PlanBox
      plan={{
        ...mine,
        next: null,
        usage: [...mine.usage, { key: 'TEACHERS', name: 'Docentes', used: 1, limit: 40 }],
      }}
    />,
  );
  expect(
    screen
      .getAllByRole('listitem')
      .map((li) => /Alumnos|Espacio|Cursos|Docentes/.exec(li.textContent)?.[0]),
  ).toEqual(['Alumnos', 'Espacio', 'Docentes']);
  expect(screen.getByRole('link', { name: 'Ver plan y consumo' })).toBeTruthy();
});

it('una institución sin plan no ve límites', async () => {
  answers['GET /institution/plan'] = () => [200, { data: null }];
  render(<PlanPage />);
  expect(await screen.findByText('Tu institución no tiene límites de plan.')).toBeTruthy();
});

it('si la lista no cabe, ofrece agregar solo los que caben', async () => {
  let sent: FormData | null = null;
  answers['POST /people/import'] = (body) => {
    sent = body as FormData;
    return sent.get('only_fit') === '1'
      ? [200, { data: { created: 2, known: 0, sections: [], courses: [], keys: [], errors: [] } }]
      : [402, { code: 'PLAN_LIMIT', message: 'La lista trae 3 alumnos.', people: 3, left: 2 }];
  };
  const loaded = vi.fn();
  render(<ImportStudents onLoaded={loaded} onClose={vi.fn()} />);
  fireEvent.change(screen.getByLabelText(/archivo/i), {
    target: { files: [new File(['a'], 'lista.csv')] },
  });
  fireEvent.click(document.querySelector('button[type=submit]') as HTMLElement);
  fireEvent.click(await screen.findByRole('button', { name: 'Agregar los primeros 2' }));
  await waitFor(() => expect(loaded).toHaveBeenCalledOnce());
});

const plan = {
  id: 'p',
  name: 'Inicial',
  audience: 'INSTITUTION',
  price_month: 290,
  price_year: null,
  trial_days: null,
  public: false,
  active: true,
  limits: { STUDENTS: 150, STORAGE_MB: 5120, MOCKS: 0 },
  use: {
    accounts: 2,
    storage_mb: 100,
    ai_usd: 1.5,
    storage_usd: null,
    paid: 0,
    near: { STUDENTS: 1 },
    full: {},
  },
};
const keys = [
  { key: 'STUDENTS', name: 'Alumnos', kind: 'COUNT' },
  { key: 'STORAGE_MB', name: 'Espacio', kind: 'COUNT' },
  { key: 'MOCKS', name: 'Simulacros', kind: 'FEATURE' },
];
const client = {
  id: 'c',
  name: 'Instituto Andino',
  suspended: false,
  last_seen_at: null,
  plan: {
    id: 'p',
    name: 'Inicial',
    state: 'LATE',
    trial: false,
    price: 290,
    period: 'MONTH',
    started_on: '2026-11-01',
    ends_on: '2026-12-01',
    next_on: null,
    next_note: null,
  },
  students: { used: 140, limit: 150 },
  storage_mb: { used: 100, limit: 5120 },
};

it('editar un plan conserva los GB y quita el límite al vaciarlo', async () => {
  const list = { plans: [plan], keys, notice_days: 30 };
  answers['GET /platform/plans'] = () => [200, { data: list }];
  answers['PUT /platform/plans/p'] = () => [200, { data: list }];
  render(<Plans edits />);
  fireEvent.click(await screen.findByRole('button', { name: 'Editar el plan Inicial' }));
  const form = within(screen.getByRole('dialog'));
  expect(form.getByLabelText<HTMLInputElement>('Espacio (GB)').value).toBe('5');
  fireEvent.change(form.getByLabelText('Alumnos'), { target: { value: '' } });
  fireEvent.click(form.getByLabelText('Simulacros'));
  fireEvent.click(form.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => expect(calls.at(-1)?.[0]).toBe('PUT /platform/plans/p'));
  expect(calls.at(-1)?.[1]).toMatchObject({
    limits: { STUDENTS: null, STORAGE_MB: 5120, MOCKS: null },
  });
});

it('cobros separa lo vencido y registra su pago con el precio acordado', async () => {
  answers['GET /platform/money'] = () => [
    200,
    {
      data: {
        monthly: 290,
        yearly: 3480,
        per_client: 290,
        overdue: 290,
        late: [client],
        payments: [],
      },
    },
  ];
  answers['GET /platform/plans'] = () => [200, { data: { plans: [plan], keys, notice_days: 30 } }];
  answers['POST /platform/clients/c/payments'] = () => [200, { data: {} }];
  render(<Money />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Registrar un pago de Instituto Andino' }),
  );
  fireEvent.change(await screen.findByLabelText('Número de operación'), {
    target: { value: '00123' },
  });
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.click(dialog.getByRole('button', { name: 'Registrar pago' }));
  await waitFor(() =>
    expect(calls.find(([key]) => key === 'POST /platform/clients/c/payments')?.[1]).toMatchObject({
      kind: 'RENEW',
      plan_id: 'p',
      amount: '290',
      reference: '00123',
    }),
  );
});

it('uso y consumo filtra a quien está cerca del límite', async () => {
  const calm = {
    ...client,
    id: 'd',
    name: 'Nido Arcoíris',
    plan: null,
    students: { used: 5, limit: null },
  };
  answers['GET /platform/clients'] = () => [200, { data: [client, calm] }];
  render(<Clients />);
  await screen.findByText('Nido Arcoíris');
  fireEvent.click(screen.getByRole('button', { name: /Cerca del límite/ }));
  expect(screen.queryByText('Nido Arcoíris')).toBeNull();
  expect(screen.getByText('Instituto Andino')).toBeTruthy();
});
