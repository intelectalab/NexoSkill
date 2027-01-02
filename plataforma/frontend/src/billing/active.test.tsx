import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { OneClient } from '../platform/OneClient';
import { Plans } from '../platform/Plans';
import type { MyPlan } from './api';
import { PlanPage } from './PlanPage';

const mine: MyPlan = {
  name: 'Académico',
  state: 'ACTIVE',
  trial: false,
  price: 320,
  period: 'MONTH',
  ends_on: '2027-01-20',
  closes_on: '2027-03-07',
  usage: [
    { key: 'STUDENTS', name: 'Alumnos', used: 205, limit: 200 },
    { key: 'STORAGE_MB', name: 'Espacio', used: 512, limit: 2048 },
  ],
  student_files_mb: 3072,
  months: [
    { month: '2027-01', students: 205 },
    { month: '2026-12', students: 1 },
  ],
  thanks: [],
  amounts: [],
  features: [],
  next: null,
  payments: [],
  plans: [],
};
const plan = (audience: 'INSTITUTION' | 'TEACHER') => ({
  id: audience,
  name: audience === 'TEACHER' ? 'Cuenta del docente' : 'Académico',
  audience,
  price_month: 320,
  price_year: null,
  trial_days: null,
  public: false,
  active: true,
  limits: { STUDENTS: 200, TEACHERS: audience === 'TEACHER' ? 1 : null, COURSES: null },
  use: {
    accounts: 0,
    storage_mb: 0,
    ai_usd: 0,
    storage_usd: null,
    paid: 0,
    near: {},
    full: {},
  },
});
const list = {
  plans: [plan('INSTITUTION'), plan('TEACHER')],
  keys: [
    { key: 'STUDENTS', name: 'Alumnos', kind: 'COUNT' },
    { key: 'TEACHERS', name: 'Docentes', kind: 'COUNT' },
    { key: 'COURSES', name: 'Cursos', kind: 'COUNT' },
  ],
  notice_days: 30,
  student_margin: 20,
};

const answers: Record<string, unknown> = {};
const calls: [string, unknown][] = [];

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  calls.length = 0;
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace(/^.*\/api\/v1/, '')}`;
    calls.push([key, typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : null]);
    return Promise.resolve(
      new Response(JSON.stringify({ data: answers[key] }), { status: key in answers ? 200 : 404 }),
    );
  });
});
afterEach(cleanup);

it('pasarse de alumnos no asusta: dice que todos siguen entrando, y trae la lista de cada mes', async () => {
  answers['GET /institution/plan'] = mine;
  render(<PlanPage />);
  expect(await screen.findByText('Alumnos que entraron este mes')).toBeTruthy();
  expect(screen.getByText('Más de lo que trae el plan. Todos siguen entrando.')).toBeTruthy();
  expect(
    screen.getByText('Las entregas de los alumnos ocupan 3 GB más. No cuentan en el plan.'),
  ).toBeTruthy();
  expect(screen.getByText(/205 alumnos hasta hoy/)).toBeTruthy();
  expect(screen.getByText('1 alumno')).toBeTruthy();
  const sheet = screen.getByRole('link', {
    name: 'Descargar en Excel los alumnos de diciembre de 2026',
  });
  expect(sheet.getAttribute('href')).toMatch(/\/api\/v1\/institution\/plan\/students\/2026-12$/);
});

it('en la ficha del cliente, los nombres solo los descarga quien cobra', async () => {
  answers['GET /platform/clients/c'] = {
    id: 'c',
    name: 'Instituto Andino',
    slug: 'andino',
    status: 'ACTIVE',
    created_at: '2026-11-01T00:00:00Z',
    last_seen_at: null,
    plan: null,
    usage: mine.usage,
    months: mine.months,
    overrides: [],
    payments: [],
  };
  answers['GET /platform/plans'] = list;
  const admin = (permissions: string[]) =>
    ({ permissions }) as unknown as Parameters<typeof OneClient>[0]['admin'];
  const { unmount } = render(<OneClient id="c" admin={admin([])} />);
  expect(await screen.findByText(/205 alumnos hasta hoy/)).toBeTruthy();
  expect(screen.queryByRole('link', { name: /Descargar en Excel/ })).toBeNull();
  unmount();
  render(<OneClient id="c" admin={admin(['billing'])} />);
  expect((await screen.findAllByRole('link', { name: /Descargar en Excel/ }))[0]).toHaveProperty(
    'pathname',
    expect.stringMatching(/\/platform\/clients\/c\/students\/2027-01$/),
  );
});

it('avisa si se pone número a lo que la lista de precios ofrece sin límite, salvo en la cuenta del docente', async () => {
  answers['GET /platform/plans'] = list;
  render(<Plans edits />);
  fireEvent.click(await screen.findByRole('button', { name: 'Editar el plan Académico' }));
  let form = within(screen.getByRole('dialog'));
  expect(form.queryByText(/La lista de precios dice/)).toBeNull();
  fireEvent.change(form.getByLabelText('Docentes'), { target: { value: '10' } });
  fireEvent.change(form.getByLabelText('Cursos'), { target: { value: '5' } });
  expect(
    form.getByText(/La lista de precios dice que esto no tiene límite: Docentes, Cursos\./),
  ).toBeTruthy();
  fireEvent.click(form.getByRole('button', { name: 'Cancelar' }));
  fireEvent.click(screen.getByRole('button', { name: 'Editar el plan Cuenta del docente' }));
  form = within(screen.getByRole('dialog'));
  expect(form.queryByText(/La lista de precios dice/)).toBeNull();
});

it('el margen de alumnos lo cambia quien edita los planes', async () => {
  answers['GET /platform/plans'] = list;
  answers['PUT /platform/plans/margin'] = { ...list, student_margin: 10 };
  const { unmount } = render(<Plans edits={false} />);
  await screen.findByText('Académico');
  expect(screen.queryByLabelText('Margen de alumnos (%)')).toBeNull();
  unmount();
  render(<Plans edits />);
  fireEvent.change(await screen.findByLabelText('Margen de alumnos (%)'), {
    target: { value: '10' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await screen.findByText('Guardamos el margen de alumnos.');
  await waitFor(() =>
    expect(calls.at(-1)).toEqual(['PUT /platform/plans/margin', { percent: '10' }]),
  );
});
