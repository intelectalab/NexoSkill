import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Draft } from '../courses/api';
import { Sale } from '../courses/setup/Sale';
import { InstitutionPage } from '../institution/InstitutionPage';
import { PLAIN } from '../template';
import { SaveButton } from '../ui/SaveButton';
import { SavePageContext, useSavePage } from '../ui/saving';
import type { CourseOffer, ModuleInput } from './api';
import { EmptyParts } from './EmptyParts';

/** El caso de la guía: inicial de 100 y cinco cuotas de 150. */
const calendar = [
  ['2027-01-12', '100.00', ['Bienvenida']],
  ['2027-01-12', '150.00', ['Módulo 1']],
  ['2027-02-12', '150.00', ['Módulo 2']],
  ['2027-03-12', '150.00', []],
].map(([due_on, amount, opens], part) => ({ part, due_on, amount, opens }));
const plan = {
  initial: '100.00',
  start: '250.00',
  calendar,
  total: '550.00',
  full: '495.00',
  full_discount: 10,
  in_order: false,
  opens_unpaid: false,
  paid_certificate: true,
};
const order = (part: number, more = {}) => ({
  id: `o${String(part)}`,
  number: 10 + part,
  total: '150.00',
  status: 'PENDING',
  method: null,
  reference: null,
  reason: null,
  at: '2027-01-12 15:00:00+00',
  paid_at: null,
  bundle: null,
  coupon: null,
  discount: '0.00',
  plan_id: 'p1',
  subscription_id: null,
  part,
  parts: 4,
  due_on: '2027-02-12',
  late: false,
  checking: false,
  online: false,
  kind: 'MODULE',
  opens: [`Módulo ${String(part - 1)}`],
  together: null,
  items: [{ course_id: 'c1', title: 'Seguridad', price: '150.00' }],
  ...more,
});

let routes: Record<string, unknown>;
let sent: { key: string; body: unknown }[];
const body = (key: string) => sent.filter((s) => s.key === key).at(-1)?.body;
const open = (role: string, path: string) => {
  history.replaceState(null, '', path);
  routes['GET /institution'] = {
    data: {
      name: 'Uno',
      brand_color: '#0b6f5a',
      level: 'HIGHER',
      logo: null,
      template: { ...PLAIN, off: [] },
    },
  };
  routes['GET /session'] = {
    data: { id: 'yo', first_name: 'Ana', last_name: 'D', email: null, role, permissions: null },
  };
  render(<InstitutionPage />);
};

beforeEach(() => {
  sent = [];
  routes = { 'GET /notices': { data: { unread: 0, items: [] } } };
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').split('?')[0] ?? ''}`;
    sent.push({
      key,
      body:
        typeof init.body === 'string'
          ? JSON.parse(init.body)
          : init.body instanceof FormData
            ? Object.fromEntries(init.body.entries())
            : null,
    });
    const answer = routes[key];
    if (answer === undefined) return Promise.reject(new Error(`Sin respuesta: ${key}`));
    return Promise.resolve(
      answer === null
        ? new Response(null, { status: 204 })
        : new Response(JSON.stringify(typeof answer === 'function' ? answer() : answer)),
    );
  });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

const offer: CourseOffer = {
  id: 'c1',
  title: 'Seguridad',
  price: null,
  parts: 1,
  listed: false,
  free: 0,
  sections: 0,
  trying: 0,
  mode: 'WHOLE',
  sells_to: 'ALL',
  may_modules: true,
  modules: null,
  suggested: 3,
  count: 4,
};
/** Lo que responde el servidor a lo que se acaba de enviar. */
const answered = () => {
  const now = body('PUT /sales/offers/c1/modules') as ModuleInput;
  return {
    data: {
      ...offer,
      price: '550.00',
      mode: 'MODULES',
      listed: true,
      modules: {
        ...plan,
        ...now,
        parts: now.amounts,
        auto: now.opens === null,
        modules: [
          { id: 's0', title: 'Bienvenida', part: 0 },
          { id: 's1', title: 'Módulo 1', part: 1 },
          { id: 's2', title: 'Módulo 2', part: 2 },
          { id: 's3', title: 'Módulo 3', part: null },
        ],
      },
    },
  };
};
/** La pantalla que contiene a «Venta y pagos», con su botón. */
function Saving({ children }: { children: ReactNode }) {
  const page = useSavePage('prueba');
  return (
    <SavePageContext value={page}>
      <SaveButton page={page} />
      {children}
    </SavePageContext>
  );
}
const save = () => userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

function Page() {
  const [now, setNow] = useState(offer);
  return (
    <Saving>
      <Sale free={false} onFree={() => undefined} offer={now} onChange={setNow} />
    </Saving>
  );
}

it('se configura por módulos: propone una cuota por módulo, muestra cómo queda antes de guardar y avisa lo que conviene mirar', async () => {
  routes['PUT /sales/offers/c1/modules'] = answered;
  render(<Page />);
  await userEvent.click(screen.getByRole('button', { name: /^Por módulos/ }));
  expect(screen.getByLabelText('Número de cuotas')).toHaveValue(3);
  // Un curso nuevo propone lo que ocurra primero, y dice qué pasará con la llave de cada módulo
  expect(screen.getByLabelText('Qué habilita la siguiente cuota')).toHaveValue('FIRST');
  expect(screen.getByText(/Se agregará la condición de pago a los 4 módulos/)).toBeVisible();
  expect(screen.getByText(/todo lo obligatorio que lleva: la misma regla/)).toBeVisible();
  expect(screen.getByText('Escribe los montos para ver cómo queda.')).toBeVisible();
  await userEvent.type(screen.getByLabelText('Pago inicial (S/)'), '100');
  await userEvent.type(screen.getByLabelText('Cada cuota (S/)'), '150');
  await userEvent.selectOptions(screen.getByLabelText('La primera cuota se paga'), 'NEXT_MONTH');

  const table = await screen.findByRole('table', undefined, { timeout: 3000 });
  expect(within(table).getByRole('row', { name: /^Inicial/ })).toHaveTextContent('Bienvenida');
  expect(within(table).getByRole('row', { name: /^Cuota 3/ })).toHaveTextContent(
    'No abre nada nuevo',
  );
  expect(body('PUT /sales/offers/c1/modules')).toMatchObject({
    initial: '100',
    amounts: ['150', '150', '150'],
    first_part: 'NEXT_MONTH',
    opens: null,
    due_by: 'FIRST',
    listed: true,
    // Se ve cómo queda, pero todavía no se guardó
    preview: true,
  });
  expect(screen.getByText(/no tendrá qué estudiar/)).toBeVisible();
  expect(screen.getByText('«Módulo 3» no se abre con ningún pago.')).toBeVisible();
  expect(screen.getByText('La cuota 3 no abre nada nuevo.')).toBeVisible();

  await userEvent.click(screen.getByRole('button', { name: 'Sí, que lo abra' }));
  await waitFor(
    () => expect(body('PUT /sales/offers/c1/modules')).toMatchObject({ initial_opens_first: true }),
    { timeout: 3000 },
  );
  await userEvent.selectOptions(screen.getByLabelText('«Módulo 3» se abre con'), 'p3');
  await waitFor(
    () =>
      expect(body('PUT /sales/offers/c1/modules')).toMatchObject({
        opens: { s0: 0, s1: 1, s2: 2, s3: 3 },
      }),
    { timeout: 3000 },
  );
  await save();
  await waitFor(() =>
    expect(body('PUT /sales/offers/c1/modules')).toMatchObject({ initial: '100', listed: true }),
  );
  expect(body('PUT /sales/offers/c1/modules')).not.toHaveProperty('preview');
  expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
  expect(screen.queryByText(/Se agregará la condición/)).toBeNull();

  // Sin fechas: se advierte, y ya no se pregunta cuándo se paga la primera
  await userEvent.selectOptions(screen.getByLabelText('Qué habilita la siguiente cuota'), 'DONE');
  expect(screen.getByText(/quien nunca termina el módulo 1 nunca debe/)).toBeVisible();
  expect(screen.queryByLabelText('La primera cuota se paga')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: /^No se vende/ }));
  expect(screen.getByText(/Se quitará la condición de pago de los 4 módulos/)).toBeVisible();
}, 20000);

it('en un colegio no se ofrece', () => {
  render(
    <Sale
      free={false}
      onFree={() => undefined}
      offer={{ ...offer, may_modules: false }}
      onChange={() => undefined}
    />,
  );
  expect(screen.queryByRole('button', { name: /^Por módulos/ })).toBeNull();
});

it('quien compra ve desde cuánto empieza, qué abre cada pago y las reglas antes de pagar', async () => {
  routes['GET /catalog'] = {
    data: [
      {
        id: 'c1',
        title: 'Seguridad',
        summary: null,
        cover: null,
        sections: [],
        free: 0,
        trial: false,
        price: '550.00',
        parts: 4,
        enrolled: false,
        order: null,
        modules: plan,
      },
    ],
    bundles: [],
    plans: [],
    subscription: null,
  };
  routes['POST /catalog/c1'] = { data: order(1) };
  routes['GET /purchases'] = { data: [order(2)], instructions: null, plan: null };
  open('STUDENT', '/catalogo');
  expect(await screen.findByText(/Desde S\/\s250/)).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Comprar: Seguridad' }));
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getAllByRole('row')).toHaveLength(5);
  expect(dialog).toHaveTextContent('El certificado se entrega al aprobar y completar los pagos.');
  expect(dialog).toHaveTextContent(/Hoy pagas S\/\s250/);
  await userEvent.selectOptions(within(dialog).getByLabelText('Cómo quieres pagar'), '1');
  expect(within(dialog).queryByRole('table')).toBeNull();
  await userEvent.selectOptions(within(dialog).getByLabelText('Cómo quieres pagar'), '4');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Crear mi orden' }));
  await waitFor(() => expect(body('POST /catalog/c1')).toEqual({ parts: 4, coupon: '' }));
});

it('adelanta dos cuotas en una sola operación', async () => {
  const data = [
    order(1, { kind: 'INITIAL', status: 'PAID', total: '100.00', opens: ['Bienvenida'] }),
    order(2),
    order(3),
    order(4, { opens: [] }),
  ];
  routes['GET /purchases'] = { data, instructions: null, plan: null };
  routes['POST /purchases/o2/payment'] = { data, instructions: null, plan: null };
  open('STUDENT', '/catalogo/compras');
  expect(await screen.findByText(/^Pago inicial/)).toBeVisible();
  expect(screen.getAllByText(/Abre «Módulo 1»/)[0]).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Ya pagué' }));
  await userEvent.selectOptions(
    screen.getByLabelText('Cuántos pagos hiciste en esa operación'),
    screen.getByRole('option', { name: /^Cuota 1 de 3 a Cuota 2 de 3: S\/\s300\.00$/ }),
  );
  await userEvent.type(screen.getByLabelText('Número de operación'), '123');
  await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  await waitFor(() =>
    expect(body('POST /purchases/o2/payment')).toMatchObject({ reference: '123', parts: 2 }),
  );
});

it('cada módulo dice cómo está, una sola vez', async () => {
  const item = (id: string, lock: unknown) => ({
    id,
    type: 'LINK',
    title: `Lectura ${id}`,
    required: true,
    completion: 'VIEW',
    done: false,
    lock,
    text: null,
  });
  const mine = {
    reason: 'MODULE',
    at: '2027-03-12',
    company: false,
    part: 3,
    amount: '150.00',
    order: 'o4',
  };
  const early = { reason: 'MODULE', at: '2027-05-12', company: false, part: 4, paid: true };
  const theirs = { reason: 'MODULE', at: '2027-04-12', company: true };
  const before = { reason: 'PREVIOUS', item: 'Módulo 1' };
  const section = (id: string, module: unknown, lock: unknown = null) => ({
    id,
    title: id,
    items: [item(id, lock)],
    module,
  });
  routes['GET /learn/courses/c1'] = {
    data: {
      id: 'c1',
      title: 'Seguridad',
      summary: null,
      level: null,
      progress: 0,
      by_modules: true,
      sections: [
        section('A', { reason: 'DONE' }),
        section('B', { reason: 'OPEN' }),
        section('C', before, before),
        section('D', mine, mine),
        section('E', theirs, theirs),
        section('F', early, early),
      ],
    },
  };
  open('STUDENT', '/cursos/c1');
  expect(await screen.findByText('Aprobado')).toBeVisible();
  expect(screen.getByText('Abierto')).toBeVisible();
  expect(screen.getByText('Primero termina «Módulo 1»')).toBeVisible();
  expect(screen.getByText(/^Cuota 3 · S\/\s150\.00$/)).toBeVisible();
  expect(
    screen.getByText(/^Se abre apenas la pagues\. Tienes plazo hasta el 12 de mar/),
  ).toBeVisible();
  expect(
    screen.getByText(/^Lo paga tu empresa\. Se abre apenas pague\. Tiene plazo hasta el 12 de abr/),
  ).toBeVisible();
  expect(screen.getByText(/^Ya la pagaste\. Se abre el 12 de may/)).toBeVisible();
  // Lo de la empresa no lo paga quien estudia, ni lo que ya está pagado
  expect(screen.getAllByRole('link', { name: /^Pagar/ })).toHaveLength(1);
  expect(screen.getByRole('link', { name: /^Pagar S\/\s150\.00: D$/ })).toHaveAttribute(
    'href',
    expect.stringMatching(/\/catalogo\/compras\/o4$/),
  );
});

const due = (id: string, more = {}) => ({
  id,
  company: false,
  student_id: 'luis',
  who: 'Luis Quispe',
  title: 'Seguridad',
  kind: 'MODULE',
  part: 3,
  parts: 6,
  total: '150.00',
  due_on: '2027-02-12',
  status: 'PENDING',
  late_days: 12,
  paid_at: null,
  reminded: false,
  can_drop: true,
  ...more,
});

it('las cuotas por cobrar se registran, se recuerdan y se reprograman con motivo', async () => {
  routes['GET /sales/receivables'] = {
    data: [
      due('d1'),
      due('d2', {
        who: 'Minera Sur',
        company: true,
        student_id: null,
        kind: 'COMPANY',
        reminded: true,
      }),
    ],
    numbers: { late: '300.00', due: '900.00', owing: 2 },
    rule: 'NO_CUT',
    meta: { total: 2, page: 1, pages: 1 },
  };
  routes['POST /sales/receivables/d1/pay'] = null;
  routes['POST /sales/receivables/d1/remind'] = null;
  routes['POST /sales/receivables/d1/move'] = null;
  open('COORDINATOR', '/ventas/cuotas');
  const row = await screen.findByRole('row', { name: /^Luis Quispe/ });
  expect(within(row).getByRole('link', { name: 'Luis Quispe' })).toHaveAttribute(
    'href',
    expect.stringMatching(/\/avance\/luis$/),
  );
  expect(screen.queryByRole('link', { name: 'Minera Sur' })).toBeNull();
  expect(row).toHaveTextContent('Cuota 2 de 5');
  expect(row).toHaveTextContent('Vencida, 12 días');
  expect(screen.getByText('Personas con deuda').nextSibling).toHaveTextContent('2');
  expect(screen.getByRole('button', { name: /^✓ Avisado: Minera Sur/ })).toBeDisabled();
  await userEvent.click(within(row).getByRole('button', { name: /^Recordar/ }));
  await waitFor(() => expect(sent.some((s) => s.key.endsWith('/d1/remind'))).toBe(true));

  await userEvent.click(await screen.findByRole('button', { name: /^Registrar pago: Luis/ }));
  let dialog = screen.getByRole('dialog');
  await userEvent.selectOptions(within(dialog).getByLabelText('Cómo pagó'), 'CASH');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Registrar pago' }));
  expect(await screen.findByText('Listo. Se registró el pago de Luis Quispe.')).toBeVisible();
  expect(body('POST /sales/receivables/d1/pay')).toMatchObject({ method: 'CASH' });

  await userEvent.click(await screen.findByRole('button', { name: /^Cambiar: Luis/ }));
  dialog = screen.getByRole('dialog');
  await userEvent.type(within(dialog).getByLabelText('Nueva fecha'), '2027-03-01');
  await userEvent.type(within(dialog).getByLabelText('Motivo'), 'Viaja.');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));
  await waitFor(() =>
    expect(body('POST /sales/receivables/d1/move')).toEqual({
      due_on: '2027-03-01',
      reason: 'Viaja.',
    }),
  );
});

it('la empresa tiene un cobro por todo el grupo, y a quien se va se le retira', async () => {
  const company = {
    id: 'e1',
    name: 'Minera Sur',
    contacts: [],
    tax_id: null,
    contact: null,
    email: null,
    phone: null,
    deals: [
      {
        id: 'd1',
        title: 'Seguridad',
        courses: ['Seguridad'],
        total: '300.00',
        status: 'OPEN',
        due_on: null,
        late: false,
        method: null,
        reference: null,
        reason: null,
        at: '2027-01-12 15:00:00+00',
        paid_at: null,
        workers: [
          {
            id: 'w1',
            first_name: 'Nora',
            last_name: 'Rojas',
            email: null,
            code: 'w1',
            last_seen: null,
            percent: 0,
            left_on: null,
          },
        ],
        charges: [
          {
            id: 'ch1',
            part: 1,
            parts: 4,
            total: '300.00',
            due_on: '2027-02-12',
            status: 'PENDING',
            late: false,
            method: null,
            reference: null,
            paid_at: null,
            reason: null,
            opens: ['Módulo 1'],
            people: [{ id: 'w1', name: 'Nora Rojas', amount: '300.00' }],
          },
        ],
      },
    ],
  };
  routes['GET /sales/companies'] = {
    data: [{ ...company, workers: 1, owed: '300.00', late: false }],
    meta: { total: 1, page: 1, pages: 1 },
  };
  routes['GET /sales/companies/e1'] = { data: company };
  routes['POST /sales/receivables/ch1/pay'] = null;
  open('COORDINATOR', '/ventas/empresas');
  await userEvent.click(await screen.findByRole('button', { name: 'Ver: Minera Sur' }));
  expect(await screen.findByText('Cobro 1 de 4')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Registrar el pago: Seguridad' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Registrar el pago: Cobro 1 de 4' }));
  const dialog = screen.getByRole('dialog');
  await userEvent.selectOptions(within(dialog).getByLabelText('Cómo pagó'), 'TRANSFER');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Registrar el pago' }));
  await waitFor(() =>
    expect(body('POST /sales/receivables/ch1/pay')).toMatchObject({ method: 'TRANSFER' }),
  );
  await userEvent.click(await screen.findByRole('button', { name: 'Retirar: Nora Rojas' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('Sale de los cobros que faltan');
});

it('al subir las cuotas se crean los módulos que faltan, y «Deshacer» deja todo como estaba', async () => {
  // Un servidor pequeño: guarda los módulos y crea uno por cada cuota que se queda sin nada
  let modules = [{ id: 's1', title: 'Módulo 1' }];
  const terms = (now: ModuleInput) => ({
    ...plan,
    ...now,
    parts: now.amounts,
    auto: now.opens === null,
    modules: modules.map((m, i) => ({ ...m, part: i < now.amounts.length ? i + 1 : null })),
    calendar: ['100', ...now.amounts].map((amount, part) => ({
      part,
      due_on: '2027-01-12',
      amount,
      opens: part > 0 && modules[part - 1] ? [modules[part - 1]?.title] : [],
    })),
  });
  routes['PUT /sales/offers/c1/modules'] = () => {
    const now = body('PUT /sales/offers/c1/modules') as ModuleInput & {
      create?: boolean;
      undo?: string[];
      preview?: boolean;
    };
    const before = modules;
    modules = modules.filter((m) => !now.undo?.includes(m.id));
    const created: string[] = [];
    while (now.create && modules.length < now.amounts.length) {
      const n = String(modules.length + 1);
      modules = [...modules, { id: `s${n}`, title: `Módulo ${n}` }];
      created.push(`s${n}`);
    }
    const data = { ...offer, mode: 'MODULES', price: '1', listed: now.listed, modules: terms(now) };
    if (now.preview) modules = before;
    return { data, created, kept: 0 };
  };
  const start = {
    ...offer,
    mode: 'MODULES' as const,
    price: '250.00',
    listed: true,
    suggested: 1,
    modules: terms({
      ...{ initial: '100.00', amounts: ['150.00'], first_part: 'SAME_DAY', first_part_on: null },
      ...{ due_day: null, full_discount: 0, sells_to: 'ALL', in_order: false, opens: null },
      ...{ opens_unpaid: false, paid_certificate: false, initial_opens_first: false },
      ...{ listed: true },
    } as ModuleInput),
  } as unknown as CourseOffer;
  const reload = vi.fn();
  function Selling() {
    const [now, setNow] = useState(start);
    return (
      <Saving>
        <Sale free={false} onFree={vi.fn()} offer={now} onChange={setNow} onModules={reload} />
      </Saving>
    );
  }
  render(<Selling />);
  const count = () => screen.getByLabelText('Número de cuotas');
  await userEvent.clear(count());
  await userEvent.type(count(), '5');
  // Antes de guardar ya se ve qué se creará, y todavía no se creó nada
  expect(await screen.findByRole('row', { name: /^Cuota 4/ }, { timeout: 3000 })).toHaveTextContent(
    'Módulo 4 (nuevo)',
  );
  expect(reload).not.toHaveBeenCalled();
  await save();
  expect(
    await screen.findByText('Se crearon 4 módulos', undefined, { timeout: 3000 }),
  ).toBeVisible();
  expect(screen.getByRole('row', { name: /^Cuota 4/ })).toHaveTextContent('Módulo 4 (nuevo)');
  expect(screen.getByRole('row', { name: /^Cuota 1/ })).not.toHaveTextContent('(nuevo)');
  expect(reload).toHaveBeenCalledTimes(1);

  await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }));
  await waitFor(() => expect(count()).toHaveValue(1));
  expect(body('PUT /sales/offers/c1/modules')).toMatchObject({
    amounts: ['150.00'],
    undo: ['s2', 's3', 's4', 's5'],
  });
  expect(screen.queryByText(/Se crearon/)).toBeNull();
  expect(screen.queryByRole('row', { name: /^Cuota 2/ })).toBeNull();
}, 15000);

it('una cuota que no abre nada se avisa en «Contenido» y ahí mismo se arregla', async () => {
  const draft = (sections: number, empty_parts: number[]) =>
    ({
      id: 'c1',
      sections: Array.from({ length: sections }, (_, i) => ({ id: `s${String(i)}`, items: [] })),
      empty_parts,
    }) as unknown as Draft;
  let made = 3;
  routes['POST /courses/c1/sections'] = () => {
    made += 1;
    return { data: draft(made, made === 4 ? [5] : []) };
  };
  function Content({ edits }: { edits: boolean }) {
    const [now, setNow] = useState(draft(3, [4, 5]));
    return <EmptyParts course={now} edits={edits} onChange={setNow} />;
  }
  const { unmount } = render(<Content edits={false} />);
  expect(screen.getByRole('status')).toHaveTextContent('Las cuotas 4 y 5 no abren ningún módulo.');
  // Sin forma de cerrarlo
  expect(screen.queryByRole('button')).toBeNull();
  unmount();
  render(<Content edits />);
  await userEvent.click(screen.getByRole('button', { name: 'Añadir 2 módulos' }));
  await waitFor(() => expect(screen.queryByText(/no abre/)).toBeNull());
  expect(sent.filter((s) => s.key === 'POST /courses/c1/sections').map((s) => s.body)).toEqual([
    { title: 'Módulo 4' },
    { title: 'Módulo 5' },
  ]);
});
