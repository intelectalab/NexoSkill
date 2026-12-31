import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { InstitutionPage } from '../institution/InstitutionPage';
import { PLAIN, type Template } from '../template';
import { eachPart, money } from './api';
import { report } from './Companies';

const selling: Template = { ...PLAIN, off: [] };
const order = (more = {}) => ({
  id: 'o1',
  number: 7,
  total: '1250.50',
  status: 'PENDING',
  method: null,
  reference: null,
  reason: null,
  at: '2026-12-23 15:00:00+00',
  paid_at: null,
  bundle: null,
  coupon: null,
  discount: '0.00',
  plan_id: null,
  subscription_id: null,
  part: 1,
  parts: 1,
  due_on: null,
  late: false,
  checking: false,
  kind: 'NORMAL',
  opens: [],
  together: null,
  items: [{ course_id: 'c1', title: 'Álgebra', price: '1250.50' }],
  ...more,
});
const reported = {
  who: 'Luis Quispe',
  status: 'REVIEW',
  method: 'YAPE',
  reference: '00112233',
};
const page = (data: unknown[], waiting = data.length) => ({
  data,
  waiting,
  month: { total: '300.00', count: 2 },
  late: { total: '66.66', count: 1 },
  meta: { total: data.length, page: 1, pages: 1 },
});
const course = (more = {}) => ({
  id: 'c1',
  title: 'Álgebra',
  summary: null,
  cover: null,
  sections: [{ title: 'Unidad 1', items: 3 }],
  free: 0,
  trial: false,
  price: '1250.50',
  parts: 1,
  enrolled: false,
  order: null,
  ...more,
});

const noPlans = { plans: [], subscription: null };
const rest = { bundles: [], instructions: null, overdue: 'NO_CUT', may_pause: true };

let routes: Record<string, unknown>;
let sent: { key: string; body: unknown }[];

const open = (
  role: string,
  path: string,
  template = selling,
  permissions: string[] | null = null,
) => {
  history.replaceState(null, '', path);
  routes['GET /institution'] = {
    data: { name: 'Uno', brand_color: '#0b6f5a', level: 'SCHOOL', logo: null, template },
  };
  routes['GET /session'] = {
    data: { id: 'yo', first_name: 'Ana', last_name: 'D', email: null, role, permissions },
  };
  render(<InstitutionPage />);
};
const body = (key: string) => sent.find((s) => s.key === key)?.body;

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
      answer instanceof Response ? answer.clone() : new Response(JSON.stringify(answer)),
    );
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('escribe los montos en soles', () => {
  expect(money('1250.5')).toMatch(/^S\/\s1,250\.50$/);
});

it('el alumno pide un curso y pasa a ver cómo pagarlo', async () => {
  routes['GET /catalog'] = {
    data: [course(), course({ id: 'c2', title: 'Física', enrolled: true })],
    ...noPlans,
    bundles: [],
  };
  routes['POST /catalog/c1'] = { data: order() };
  routes['GET /purchases'] = { data: [order()], instructions: 'Yape al 999 888 777' };
  open('STUDENT', '/catalogo');
  expect(await screen.findByText('Ya estás en este curso')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Comprar: Álgebra' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('Todavía no se cobra nada');
  expect(screen.queryByLabelText('Cómo quieres pagar')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Crear mi orden' }));
  expect(await screen.findByText('Yape al 999 888 777')).toBeVisible();
  expect(location.pathname).toBe('/catalogo/compras');
});

it('avisa su pago y queda esperando', async () => {
  routes['GET /purchases'] = {
    data: [order({ reason: 'El número no aparece.' })],
    instructions: null,
  };
  routes['POST /purchases/o1/payment'] = {
    data: [order({ status: 'REVIEW', method: 'PLIN', reference: '55' })],
    instructions: null,
  };
  open('STUDENT', '/catalogo/compras');
  expect(await screen.findByText(/No encontraron tu pago/)).toHaveTextContent(
    'El número no aparece.',
  );
  expect(screen.getByText(/Pregúntale antes de pagar/)).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Ya pagué' }));
  await userEvent.selectOptions(screen.getByLabelText('Cómo pagaste'), 'Plin');
  expect(screen.queryByRole('option', { name: 'Efectivo' })).toBeNull();
  await userEvent.type(screen.getByLabelText('Número de operación'), '55');
  await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  expect(await screen.findByText(/Plin, operación 55/)).toBeVisible();
  expect(body('POST /purchases/o1/payment')).toEqual({ method: 'PLIN', reference: '55' });
});

it('sin vender, el alumno no ve la opción', async () => {
  routes['GET /learn/courses'] = { data: [] };
  open('STUDENT', '/cursos', PLAIN);
  await screen.findAllByText('Mis cursos');
  expect(screen.queryByText('Explorar cursos')).toBeNull();
});

it('la institución confirma un pago avisado, o dice que no llegó', async () => {
  routes['GET /sales'] = page([order(reported)]);
  routes['POST /sales/o1/confirm'] = { data: order(reported) };
  routes['POST /sales/o1/reject'] = { data: order(reported) };
  open('COORDINATOR', '/ventas');
  await userEvent.click(await screen.findByRole('button', { name: /^Confirmar pago: Luis/ }));
  expect(screen.getByRole('dialog')).toHaveTextContent(/Yape, operación 00112233/);
  await userEvent.click(screen.getByRole('button', { name: 'Sí, me llegó' }));
  await waitFor(() => expect(body('POST /sales/o1/confirm')).toEqual({}));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

  await userEvent.click(screen.getByRole('button', { name: /^No llegó: Luis/ }));
  await userEvent.type(screen.getByLabelText('Motivo'), 'No aparece');
  await userEvent.click(screen.getByRole('button', { name: 'Avisarle' }));
  await waitFor(() => expect(body('POST /sales/o1/reject')).toEqual({ reason: 'No aparece' }));
});

it('si el número ya pagó otra orden, lo dice', async () => {
  routes['GET /sales'] = page([order(reported)]);
  routes['POST /sales/o1/confirm'] = new Response(
    JSON.stringify({
      message: 'x',
      errors: { reference: ['Ese número de operación ya pagó otra orden.'] },
    }),
    { status: 422 },
  );
  open('COORDINATOR', '/ventas');
  await userEvent.click(await screen.findByRole('button', { name: /^Confirmar pago/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Sí, me llegó' }));
  expect(await screen.findByText('Ese número de operación ya pagó otra orden.')).toBeVisible();
});

it('registra una venta cobrada en persona, con el precio del curso', async () => {
  routes['GET /sales'] = page([]);
  routes['GET /sales/offers'] = {
    data: [{ id: 'c1', title: 'Álgebra', price: '120.50', parts: 1, listed: true }],
    ...rest,
  };
  routes['GET /course-people'] = {
    data: [{ id: 'luis', first_name: 'Luis', last_name: 'Quispe', email: null, code: 'A1' }],
  };
  routes['POST /sales'] = { data: order({ who: 'Luis Quispe', status: 'PAID' }) };
  open('COORDINATOR', '/ventas');
  await userEvent.click(await screen.findByRole('button', { name: 'Registrar una venta' }));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.type(dialog.getByLabelText('Quién compra'), 'luis');
  await userEvent.click(await dialog.findByRole('button', { name: /^Elegir: Luis/ }));
  await userEvent.selectOptions(dialog.getByLabelText('Qué compra'), 'Álgebra');
  expect(dialog.getByLabelText('Precio total, en soles')).toHaveValue('120.50');
  await userEvent.selectOptions(dialog.getByLabelText('Cómo pagó'), 'Efectivo');
  await userEvent.click(dialog.getByRole('button', { name: 'Registrar venta' }));
  expect(await screen.findByText('Listo. Luis Quispe ya está en «Álgebra».')).toBeVisible();
  expect(body('POST /sales')).toEqual({
    student_id: 'luis',
    product_id: 'c1',
    bundle: false,
    parts: 1,
    amount: '120.50',
    method: 'CASH',
    reference: '',
  });
});

it('pone el precio de un curso y cómo se paga', async () => {
  const offers = {
    data: [
      {
        id: 'c1',
        title: 'Álgebra',
        price: null,
        parts: 1,
        listed: false,
        free: 0,
        sections: 3,
        trying: 2,
      },
    ],
    ...rest,
  };
  routes['GET /sales/offers'] = offers;
  routes['PUT /sales/offers/c1'] = offers;
  routes['PUT /sales/instructions'] = offers;
  open('COORDINATOR', '/ventas/precios');
  await userEvent.type(await screen.findByLabelText('Instrucciones para pagar'), 'Yape al 999');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar: Cómo te pagan' }));
  await userEvent.type(screen.getByLabelText(/^Precio de «Álgebra»/), '80');
  await userEvent.selectOptions(
    screen.getByLabelText('Se puede pagar en: Álgebra'),
    'Hasta 3 cuotas',
  );
  expect(screen.getByText('2 personas lo están probando')).toBeVisible();
  await userEvent.selectOptions(
    screen.getByLabelText('Se puede probar gratis: Álgebra'),
    'Los 2 primeros módulos',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Guardar: Álgebra' }));
  await waitFor(() =>
    expect(body('PUT /sales/offers/c1')).toEqual({
      price: '80',
      parts: 3,
      listed: true,
      free: 2,
      public: false,
      featured: false,
    }),
  );
  expect(body('PUT /sales/instructions')).toEqual({ instructions: 'Yape al 999' });
});

it('quien no tiene el permiso no entra a Ventas', async () => {
  open('COORDINATOR', '/ventas', selling, ['courses.edit']);
  await waitFor(() => expect(location.pathname).toBe('/'));
  expect(sent.some((s) => s.key.startsWith('GET /sales'))).toBe(false);
});

it('reparte las cuotas como el servidor', () => {
  expect(eachPart('100.00', 3)).toEqual(['33.33', '33.34']);
  expect(eachPart('0.29', 1)).toEqual(['0.29', '0.29']);
});

it('compra un paquete en cuotas, con un cupón', async () => {
  routes['GET /catalog'] = {
    ...noPlans,
    data: [],
    bundles: [
      {
        id: 'b1',
        title: 'Todo ciencias',
        summary: null,
        price: '200.00',
        parts: 3,
        courses: ['Álgebra', 'Física'],
        enrolled: false,
        order: null,
      },
    ],
  };
  routes['POST /catalog/quote'] = {
    data: { price: '200.00', discount: '100.00', total: '100.00' },
  };
  routes['POST /catalog/bundles/b1'] = { data: order() };
  routes['GET /purchases'] = { data: [], instructions: null };
  open('STUDENT', '/catalogo');
  await userEvent.click(await screen.findByRole('button', { name: 'Comprar: Todo ciencias' }));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.type(dialog.getByLabelText(/^Cupón/), 'mitad');
  await userEvent.click(dialog.getByRole('button', { name: 'Aplicar' }));
  expect(await dialog.findByText(/Descuento: S/)).toHaveTextContent('100.00');
  await userEvent.selectOptions(dialog.getByLabelText('Cómo quieres pagar'), '3');
  expect(dialog.getByText(/La última es de/)).toHaveTextContent('33.34');
  await userEvent.click(dialog.getByRole('button', { name: 'Crear mi orden' }));
  await waitFor(() => expect(location.pathname).toBe('/catalogo/compras'));
  expect(body('POST /catalog/bundles/b1')).toEqual({ parts: 3, coupon: 'mitad' });
});

it('sus cuotas van juntas y se paga la que toca', async () => {
  const part = (n: number, more = {}) =>
    order({
      id: `o${String(n)}`,
      number: n,
      plan_id: 'p1',
      part: n,
      parts: 3,
      total: '33.33',
      due_on: `2027-0${String(n)}-28`,
      ...more,
    });
  routes['GET /purchases'] = {
    data: [part(3), part(2, { late: true }), part(1, { status: 'PAID', method: 'CASH' })],
    instructions: 'Yape',
  };
  open('STUDENT', '/catalogo/compras');
  expect(await screen.findByText(/^Cuota 2 de 3, venció el/)).toBeVisible();
  expect(screen.getAllByRole('button', { name: 'Ya pagué' })).toHaveLength(1);
  // Con una cuota pagada ya está dentro, y no se arrepiente solo
  expect(screen.getByText('Entrar al curso')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Ya no lo quiero' })).toBeNull();
});

it('crea un paquete y un cupón', async () => {
  const offers = {
    ...rest,
    data: [
      { id: 'c1', title: 'Álgebra', price: '80.00', parts: 1, listed: true },
      { id: 'c2', title: 'Física', price: null, parts: 1, listed: false },
    ],
  };
  routes['GET /sales/offers'] = offers;
  routes['POST /sales/bundles'] = offers;
  routes['GET /sales/coupons'] = { data: [] };
  routes['POST /sales/coupons'] = { data: [] };
  open('COORDINATOR', '/ventas/paquetes');
  await screen.findByText('Todavía no hay paquetes.');
  await userEvent.click(screen.getByRole('button', { name: 'Crear un paquete' }));
  await userEvent.type(screen.getByLabelText('Nombre'), 'Ciencias');
  await userEvent.click(screen.getByLabelText('Álgebra'));
  await userEvent.click(screen.getByLabelText('Física'));
  await userEvent.type(screen.getByLabelText('Precio, en soles'), '150');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() =>
    expect(body('POST /sales/bundles')).toEqual({
      title: 'Ciencias',
      summary: '',
      price: '150',
      parts: 1,
      listed: true,
      courses: ['c1', 'c2'],
      categories: [],
    }),
  );

  await userEvent.click(screen.getByRole('link', { name: 'Cupones' }));
  await screen.findByText('Todavía no hay cupones.');
  await userEvent.click(screen.getByRole('button', { name: 'Crear un cupón' }));
  await userEvent.type(screen.getByLabelText('Código'), 'VERANO');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() =>
    expect(body('POST /sales/coupons')).toMatchObject({
      code: 'VERANO',
      percent: '10',
      courses: null,
      max_uses: '50',
      active: true,
    }),
  );
});

it('en un colegio no ofrece cortar el acceso por una deuda', async () => {
  routes['GET /sales/offers'] = { ...rest, data: [], may_pause: false };
  open('COORDINATOR', '/ventas/precios');
  expect(await screen.findByText(/no se corta el acceso por una deuda/)).toBeVisible();
  expect(screen.queryByRole('radio')).toBeNull();
});

it('el curso en espera dice por qué y lleva a pagar', async () => {
  routes['GET /learn/courses/c1'] = {
    data: {
      id: 'c1',
      title: 'Álgebra',
      summary: null,
      level: null,
      progress: 50,
      on_hold: true,
      sections: [
        {
          id: 's1',
          title: 'Unidad 1',
          items: [
            {
              id: 'i1',
              type: 'LINK',
              title: 'Dos',
              required: true,
              completion: 'VIEW',
              done: false,
              lock: { reason: 'PAYMENT' },
              text: null,
            },
          ],
        },
      ],
    },
  };
  open('STUDENT', '/cursos/c1');
  expect(await screen.findByText(/Tienes una cuota vencida/)).toBeVisible();
  expect(screen.getByText('Se abre cuando se confirme tu pago vencido')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Ver mis compras' })).toHaveAttribute(
    'href',
    '/catalogo/compras',
  );
});

it('prueba gratis un curso desde el catálogo y ve qué se abre al comprarlo', async () => {
  routes['GET /catalog'] = {
    data: [
      course({ free: 1 }),
      course({ id: 'c2', title: 'Física', free: 2, trial: true }),
      course({ id: 'c3', title: 'Química', free: 1, enrolled: true }),
    ],
    ...noPlans,
    bundles: [],
  };
  routes['POST /catalog/c1/trial'] = new Response(null, { status: 204 });
  routes['GET /learn/courses/c1'] = {
    data: {
      id: 'c1',
      title: 'Álgebra',
      summary: null,
      level: null,
      progress: 0,
      on_trial: true,
      sections: [
        {
          id: 's2',
          title: 'Unidad 2',
          items: [
            {
              id: 'i2',
              type: 'LINK',
              title: 'Dos',
              required: true,
              completion: 'VIEW',
              done: false,
              lock: { reason: 'TRIAL' },
              text: null,
            },
          ],
        },
      ],
    },
  };
  open('STUDENT', '/catalogo');
  expect(await screen.findByText('El primer módulo es gratis')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Seguir probando: Física' })).toHaveAttribute(
    'href',
    '/cursos/c2',
  );
  expect(screen.getAllByRole('button', { name: /^Probar gratis/ })).toHaveLength(1);
  await userEvent.click(screen.getByRole('button', { name: 'Probar gratis: Álgebra' }));
  expect(await screen.findByText(/Estás probando este curso gratis/)).toBeVisible();
  expect(location.pathname).toBe('/cursos/c1');
  expect(screen.getByText('Se abre al comprar el curso')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Comprar el curso' })).toHaveAttribute(
    'href',
    '/catalogo',
  );
});

const worker = (id: string, first_name: string, percent: number | null) => ({
  id,
  first_name,
  last_name: 'Rojas',
  email: `${id}@sur.test`,
  code: null,
  last_seen: null,
  percent,
  left_on: null,
});
const deal = (more = {}) => ({
  id: 'd1',
  title: 'Álgebra',
  courses: ['Álgebra'],
  total: '900.50',
  status: 'OPEN',
  due_on: '2026-12-01',
  late: true,
  method: null,
  reference: null,
  reason: null,
  at: '2026-11-01 15:00:00+00',
  paid_at: null,
  workers: [worker('w1', 'Nora', 100), worker('w2', 'Ciro', 40)],
  charges: null,
  ...more,
});
const company = (deals: unknown[] = [deal()]) => ({
  id: 'e1',
  name: 'Minera Sur',
  tax_id: '20123456789',
  contacts: [],
  email: null,
  phone: null,
  deals,
});
const openCompany = async (deals?: unknown[], permissions: string[] | null = null) => {
  routes['GET /sales/companies'] = {
    data: [{ ...company(), workers: 2, owed: '900.50', late: true }],
    meta: { total: 1, page: 1, pages: 1 },
  };
  routes['GET /sales/companies/e1'] = { data: company(deals) };
  routes['GET /sales/offers'] = {
    ...rest,
    data: [
      {
        id: 'c2',
        title: 'Física',
        price: null,
        parts: 1,
        listed: true,
        free: 0,
        sections: 1,
        trying: 0,
      },
    ],
  };
  open('COORDINATOR', '/ventas/empresas', selling, permissions);
  expect(await screen.findByText(/Debe S\/\s900\.50/)).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Ver: Minera Sur' }));
};

it('muestra cómo va cada trabajador y registra el pago de la empresa', async () => {
  await openCompany();
  expect(await screen.findByText('Terminaron 1 de 2')).toBeVisible();
  expect(screen.getByRole('progressbar', { name: 'Ciro Rojas' })).toHaveAttribute(
    'aria-valuenow',
    '40',
  );
  routes['POST /sales/companies/e1/deals/d1/pay'] = {
    data: company([
      deal({
        status: 'PAID',
        late: false,
        method: 'TRANSFER',
        reference: '77',
        paid_at: '2026-12-20 15:00:00+00',
      }),
    ]),
  };
  await userEvent.click(screen.getByRole('button', { name: 'Registrar el pago: Álgebra' }));
  await userEvent.selectOptions(screen.getByLabelText('Cómo pagó'), 'TRANSFER');
  await userEvent.type(screen.getByLabelText(/Número de operación/), '77');
  await userEvent.click(screen.getByRole('button', { name: 'Registrar el pago' }));
  expect(await screen.findByText(/por Transferencia, operación 77/)).toBeVisible();
  expect(body('POST /sales/companies/e1/deals/d1/pay')).toEqual({
    method: 'TRANSFER',
    reference: '77',
  });
});

it('inscribe con una lista y a quienes ya inscribió antes, y dice qué filas fallaron', async () => {
  await openCompany();
  routes['POST /sales/companies/e1/deals'] = {
    data: company([deal({ id: 'd2', title: 'Física' }), deal()]),
    result: {
      enrolled: 3,
      created: 1,
      errors: [{ row: 4, name: 'Mal', message: 'La fecha no es válida.' }],
      keys: [],
    },
  };
  await userEvent.click(await screen.findByRole('button', { name: 'Inscribir trabajadores' }));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.selectOptions(await dialog.findByLabelText('Qué contrata'), 'c2');
  await userEvent.click(dialog.getByLabelText('Elegir a todos'));
  await userEvent.upload(
    dialog.getByLabelText(/Lista de trabajadores/),
    new File(['x'], 'lista.csv'),
  );
  await userEvent.click(dialog.getByLabelText(/La empresa me dio estos datos/));
  await userEvent.type(dialog.getByLabelText(/Monto total/), '500');
  await userEvent.click(dialog.getByRole('button', { name: 'Inscribir' }));
  expect(await screen.findByText('Listo. Se inscribió a 3 trabajadores.')).toBeVisible();
  expect(screen.getByRole('dialog')).toHaveTextContent('Fila 4 · Mal');
  expect(body('POST /sales/companies/e1/deals')).toMatchObject({
    product_id: 'c2',
    bundle: '0',
    amount: '500',
    signed: '1',
    'students[]': 'w2',
  });
});

it('le envía a la empresa su enlace y confirma que su gente ya fue informada', async () => {
  const worked = { ...worker('w1', 'Nora', 100), informed: false };
  const shown = { ...company([deal({ workers: [worked] })]), email: 'rrhh@sur.test', access: null };
  await openCompany();
  await screen.findByText('Terminaron 1 de 2');
  expect(screen.getByText(/Escribe el correo de la empresa/)).toBeVisible();
  cleanup();

  await openCompany();
  routes['GET /sales/companies/e1'] = { data: shown };
  cleanup();
  open('COORDINATOR', '/ventas/empresas');
  await userEvent.click(await screen.findByRole('button', { name: 'Ver: Minera Sur' }));
  const access = { until: '2027-01-25 15:00:00+00', open: true, seen_at: null };
  routes['POST /sales/companies/e1/access'] = { data: { ...shown, access } };
  await userEvent.click(await screen.findByRole('button', { name: 'Enviar el enlace' }));
  expect(await screen.findByText(/Todavía no lo abrió/)).toBeVisible();

  routes['PUT /sales/companies/e1/deals/d1/informed'] = {
    data: { ...shown, access, deals: [deal({ workers: [{ ...worked, informed: true }] })] },
  };
  await userEvent.click(screen.getByRole('button', { name: 'Ya fueron informados: Álgebra' }));
  await userEvent.click(screen.getByRole('button', { name: 'Sí, ya lo saben' }));
  await waitFor(() => expect(screen.queryByText(/todavía no ve a/)).toBeNull());
});

it('la empresa abre su enlace sin cuenta; vencido, pide otro', async () => {
  routes['POST /company-door/look'] = {
    data: {
      company: 'Minera Sur',
      institution: 'Uno',
      until: '2027-01-25 15:00:00+00',
      deals: [
        {
          id: 'd1',
          title: 'Álgebra',
          courses: ['Álgebra'],
          hidden: 2,
          workers: [{ id: 'w1', name: 'Nora Rojas', percent: 100, last_seen: null }],
        },
      ],
    },
  };
  open('STUDENT', '/empresa#secreto');
  expect(await screen.findByText('Terminaron 1 de 1')).toBeVisible();
  expect(screen.getByText(/Falta mostrar a 2 personas/)).toBeVisible();
  expect(body('POST /company-door/look')).toEqual({ link: 'secreto' });
  cleanup();

  routes['POST /company-door/look'] = new Response(JSON.stringify({ message: 'x' }), {
    status: 410,
  });
  routes['POST /company-door/again'] = new Response(null, { status: 202 });
  open('STUDENT', '/empresa#secreto');
  await userEvent.click(await screen.findByRole('button', { name: 'Pedir otro enlace' }));
  expect(await screen.findByText(/llega otro a ese correo/)).toBeVisible();
});

it('en un curso lleno se pide que avisen, y se puede dejar de esperar', async () => {
  const full = { full: true, closed: 'Este curso ya no tiene cupos.', waiting: null };
  routes['GET /catalog'] = { data: [course(full)], ...noPlans, bundles: [] };
  routes['POST /catalog/c1/wait'] = {
    data: [course({ ...full, waiting: 3 })],
    ...noPlans,
    bundles: [],
  };
  routes['DELETE /learn/courses/c1/wait'] = new Response(null, { status: 204 });
  open('STUDENT', '/catalogo');
  const ask = await screen.findByRole('button', { name: 'Avisarme cuando haya un cupo: Álgebra' });
  expect(screen.queryByRole('button', { name: 'Comprar: Álgebra' })).toBeNull();
  await userEvent.click(ask);
  expect(await screen.findByText(/Hay 2 antes que tú/)).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Ya no esperar: Álgebra' }));
  expect(await screen.findByText('Este curso ya no tiene cupos.')).toBeVisible();
});

it('sin permiso para agregar personas, avisa que solo entran quienes tienen cuenta', async () => {
  await openCompany([], ['sales.manage']);
  await userEvent.click(await screen.findByRole('button', { name: 'Inscribir trabajadores' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('solo entran quienes ya tienen cuenta');
  expect(screen.queryByText('Descargar plantilla')).toBeNull();
});

it('el avance que se descarga trae a cada trabajador', () => {
  expect(report([worker('w1', 'Nora', 100), worker('w2', 'Ciro', null)])).toContain(
    '"Rojas";"Ciro";"w2@sur.test";"Ya no está en el curso";"Todavía no entró"',
  );
});

const plan = (more = {}) => ({
  title: 'Plan dos',
  price: '59.90',
  included: 2,
  status: 'ACTIVE',
  renews_on: '2027-02-28',
  late: false,
  cancelling: false,
  may_change: true,
  courses: [{ id: 'c1', title: 'Álgebra' }],
  options: [{ id: 'c2', title: 'Física' }],
  ...more,
});
const offered = {
  id: 'p1',
  title: 'Plan dos',
  summary: null,
  price: '59.90',
  included: 2,
  courses: ['Álgebra', 'Física', 'Química'],
};

it('se suscribe a un plan por mes y pasa a ver cómo pagarlo', async () => {
  routes['GET /catalog'] = { data: [], bundles: [], plans: [offered], subscription: null };
  routes['POST /catalog/plans/p1'] = { data: order() };
  routes['GET /purchases'] = {
    data: [order({ subscription_id: 's1', items: [{ course_id: null, title: 'Plan dos' }] })],
    instructions: 'Yape al 999 888 777',
    plan: plan({ status: 'PENDING', renews_on: null, courses: [] }),
  };
  open('STUDENT', '/catalogo');
  expect(await screen.findByText('Incluye 2 cursos, a elegir entre 3')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Suscribirme: Plan dos' }));
  expect(screen.getByRole('dialog')).toHaveTextContent(/59\.90 cada mes/);
  await userEvent.click(screen.getByRole('button', { name: 'Crear mi orden' }));
  expect(await screen.findByText('Un mes de plan')).toBeVisible();
  // Sin pagar todavía no hay cursos que elegir
  expect(screen.queryByText('Tu plan: Plan dos')).toBeNull();
});

it('con un plan activo no ofrece tomar otro', async () => {
  routes['GET /catalog'] = {
    data: [],
    bundles: [],
    plans: [offered, { ...offered, id: 'p2', title: 'Todo' }],
    subscription: { plan_id: 'p1', active: true },
  };
  open('STUDENT', '/catalogo');
  expect(await screen.findByText('Es tu plan')).toBeVisible();
  expect(screen.getByText(/Podrás tomarlo cuando termine/)).toBeVisible();
  expect(screen.queryByRole('button', { name: /^Suscribirme/ })).toBeNull();
});

it('elige, cambia y cancela desde su plan', async () => {
  const paid = order({ status: 'PAID', subscription_id: 's1', method: 'CASH' });
  const mine = (more = {}) => ({ data: [paid], instructions: null, plan: plan(more) });
  const both = [
    { id: 'c1', title: 'Álgebra' },
    { id: 'c2', title: 'Física' },
  ];
  routes['GET /purchases'] = mine();
  routes['POST /plan/courses'] = mine({
    courses: both,
    options: [{ id: 'c3', title: 'Química' }],
  });
  open('STUDENT', '/catalogo/compras');
  expect(await screen.findByText('1 de 2 elegidos')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Elegir un curso' }));
  let dialog = within(screen.getByRole('dialog'));
  await userEvent.selectOptions(dialog.getByLabelText('Qué curso'), 'c2');
  await userEvent.click(dialog.getByRole('button', { name: 'Elegir un curso' }));
  expect(await screen.findByText('2 de 2 elegidos')).toBeVisible();
  expect(body('POST /plan/courses')).toEqual({ course_id: 'c2', instead: null });
  expect(screen.queryByRole('button', { name: 'Elegir un curso' })).toBeNull();

  sent = [];
  routes['POST /plan/courses'] = mine({ courses: both, may_change: false });
  await userEvent.click(screen.getByRole('button', { name: 'Cambiar: Álgebra' }));
  dialog = within(screen.getByRole('dialog'));
  await userEvent.selectOptions(dialog.getByLabelText('Qué curso'), 'c3');
  await userEvent.click(dialog.getByRole('button', { name: 'Cambiar curso' }));
  expect(await screen.findByText(/Ya hiciste el cambio de este mes/)).toBeVisible();
  expect(body('POST /plan/courses')).toEqual({ course_id: 'c3', instead: 'c1' });
  expect(screen.queryByRole('button', { name: /^Cambiar:/ })).toBeNull();

  routes['POST /plan/cancel'] = mine({ cancelling: true });
  await userEvent.click(screen.getByRole('button', { name: 'Cancelar mi plan' }));
  await userEvent.click(screen.getByRole('button', { name: 'Sí, cancelar' }));
  expect(await screen.findByText(/^Lo cancelaste: tienes tus cursos hasta el/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Seguir con mi plan' })).toBeVisible();
});

it('la institución crea un plan y deja de renovar una suscripción', async () => {
  const saved = {
    ...offered,
    listed: true,
    ready: true,
    people: 1,
    courses: [{ id: 'c1', title: 'Álgebra' }],
    categories: [],
    loose: ['c1'],
  };
  const person = {
    id: 's1',
    who: 'Luis Quispe',
    title: 'Plan dos',
    price: '59.90',
    included: 1,
    status: 'ACTIVE',
    renews_on: '2027-02-28',
    late: false,
    cancelling: false,
    ended_at: null,
    courses: ['Álgebra'],
  };
  const meta = { total: 1, page: 1, pages: 1 };
  routes['GET /sales/plans'] = { data: [], offered: true };
  routes['POST /sales/plans'] = { data: [saved], offered: true };
  routes['GET /sales/subscriptions'] = { data: [person], meta };
  routes['GET /sales/offers'] = {
    ...rest,
    data: [{ id: 'c1', title: 'Álgebra', price: null, parts: 1, listed: false }],
  };
  open('COORDINATOR', '/ventas/planes');
  await userEvent.click(await screen.findByRole('button', { name: 'Crear un plan' }));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.type(dialog.getByLabelText('Nombre'), 'Plan dos');
  await userEvent.type(dialog.getByLabelText('Precio al mes, en soles'), '59.90');
  await userEvent.click(await dialog.findByLabelText('Álgebra'));
  await userEvent.click(dialog.getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByText('1 persona suscrita')).toBeVisible();
  expect(body('POST /sales/plans')).toEqual({
    title: 'Plan dos',
    summary: '',
    price: '59.90',
    included: 1,
    listed: true,
    courses: ['c1'],
    categories: [],
  });

  routes['POST /sales/subscriptions/s1/cancel'] = new Response(null, { status: 204 });
  await userEvent.click(screen.getByRole('button', { name: 'No renovar: Luis Quispe' }));
  routes['GET /sales/subscriptions'] = { data: [{ ...person, cancelling: true }], meta };
  await userEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'No renovar' }),
  );
  expect(await screen.findByText(/^No se renueva: termina el/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Volver a renovar: Luis Quispe' })).toBeVisible();
});

it('donde nada se corta por una deuda explica por qué no hay planes', async () => {
  routes['GET /sales/plans'] = { data: [], offered: false };
  open('COORDINATOR', '/ventas/planes');
  expect(await screen.findByText(/no se usan en kinder, primaria ni colegio/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Crear un plan' })).toBeNull();
});

const shelf = () => [
  course({ id: 'm1', title: 'Aritmética', category: 'Matemática', difficulty: 'BASIC' }),
  course({ id: 'm2', title: 'Cálculo', category: 'Matemática', difficulty: 'ADVANCED' }),
  course({ id: 'l1', title: 'Redacción', category: 'Lenguaje' }),
  course({ id: 'x1', title: 'Ajedrez' }),
  course({ id: 'l2', title: 'Ortografía', category: 'Lenguaje' }),
];

it('explorar: primero las categorías con su avance, y el buscador perdona una letra', async () => {
  routes['GET /catalog'] = { data: shelf(), ...noPlans, bundles: [] };
  routes['GET /learn/courses'] = {
    data: [{ id: 'm1', title: 'Aritmética', progress: 40, next: null }],
  };
  routes['GET /catalog/level'] = { data: { ready: true, last: null, again_on: null } };
  open('STUDENT', '/catalogo');
  const math = await screen.findByRole('link', { name: /^Matemática/ });
  expect(math).toHaveTextContent('2 cursos');
  expect(await within(math).findByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
  expect(screen.queryByText('Cálculo')).toBeNull();
  // Lo que no tiene categoría también se encuentra
  expect(screen.getByText('Ajedrez')).toBeVisible();

  await userEvent.type(screen.getByLabelText('Buscar un curso'), 'ortografya');
  expect(screen.getByText('Ortografía')).toBeVisible();
  expect(screen.queryByText('Ajedrez')).toBeNull();
  await userEvent.clear(screen.getByLabelText('Buscar un curso'));

  await userEvent.click(screen.getByRole('link', { name: /^Matemática/ }));
  expect(await screen.findByRole('link', { name: 'Descubrir mi nivel' })).toHaveAttribute(
    'href',
    `/catalogo/nivel/${encodeURIComponent('Matemática')}`,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Avanzado' }));
  expect(screen.queryByText('Aritmética')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Intermedio' })).toBeNull();
  await userEvent.click(screen.getByRole('link', { name: 'Todas las categorías' }));
  expect(location.pathname).toBe('/catalogo');
});

it('la prueba de nivel pasa de una pregunta a otra sin decir si acertó, y propone', async () => {
  const question = (id: string) => ({
    id,
    kind: 'short_text',
    prompt: { stem: `¿${id}?`, max_length: 80 },
    response: null,
    result: null,
  });
  const at = (answered: number, id: string | null, result: unknown = null) => ({
    data: { id: 't', total: 5, answered, question: id && question(id), result },
  });
  routes['GET /catalog'] = { data: shelf(), ...noPlans, bundles: [] };
  routes['GET /catalog/level'] = {
    data: {
      ready: true,
      last: { difficulty: 'ADVANCED', at: '2026-12-26' },
      again_on: '2027-01-02',
    },
  };
  routes['POST /catalog/level'] = at(3, 'Cuatro');
  routes['POST /catalog/level/t/questions/Cuatro'] = at(4, 'Cinco');
  routes['POST /catalog/level/t/questions/Cinco'] = at(5, null, {
    right: 4,
    difficulty: 'ADVANCED',
  });
  open('STUDENT', `/catalogo/nivel/${encodeURIComponent('Matemática')}`);
  expect(await screen.findByText('Pregunta 4 de 5')).toBeVisible();
  await userEvent.type(screen.getByRole('textbox'), 'a{Enter}');
  expect(await screen.findByText('Pregunta 5 de 5')).toBeVisible();
  expect(screen.getByRole('textbox')).toHaveValue('');
  await userEvent.type(screen.getByRole('textbox'), 'b{Enter}');
  expect(await screen.findByText('Acertaste 4 de 5.')).toBeVisible();
  await userEvent.click(screen.getByRole('link', { name: 'Ver los cursos' }));
  // Llega con el nivel propuesto, y puede ver los demás
  expect(await screen.findByRole('button', { name: 'Avanzado', pressed: true })).toBeVisible();
  expect(screen.queryByText('Aritmética')).toBeNull();
  expect(screen.queryByRole('link', { name: 'Repetir la prueba' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Todos' }));
  expect(screen.getByText('Aritmética')).toBeVisible();
});
