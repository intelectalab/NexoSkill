import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { InstitutionPage } from '../institution/InstitutionPage';
import { PLAIN } from '../template';
import type { PayResult } from './api';

const ID = '11111111-1111-4111-8111-111111111111';
const order = {
  id: ID,
  number: 7,
  total: '120.50',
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
  online: true,
  items: [{ course_id: 'c1', title: 'Álgebra', price: '120.50' }],
};
const form = {
  public_key: 'pk_live_inventada',
  cents: 12050,
  total: '120.50',
  title: 'Álgebra',
  number: 7,
  course_id: 'c1',
  plan: false,
  email: 'luis@ejemplo.test',
  first_name: 'Luis',
  last_name: 'Quispe',
};
const PAY = `POST /purchases/${ID}/online`;

let routes: Record<string, unknown>;
let sent: { key: string; body: unknown }[];
let results: (PayResult | number)[];
let checkout: { culqi?: () => void; token?: unknown; error?: unknown; close: () => void };
let config: unknown[];
let failing: boolean;

const open = (role: string, path: string) => {
  history.replaceState(null, '', path);
  routes['GET /institution'] = {
    data: {
      name: 'Uno',
      brand_color: '#0b6f5a',
      level: 'ACADEMY',
      logo: null,
      template: { ...PLAIN, off: [] },
    },
  };
  routes['GET /session'] = {
    data: { id: 'yo', first_name: 'Ana', last_name: 'D', email: null, role, permissions: null },
  };
  render(<InstitutionPage />);
};
/** Lo que haría Culqi cuando la persona llena el formulario. */
const fill = async () => {
  await userEvent.click(await screen.findByRole('button', { name: /^Pagar S/ }));
  await waitFor(() => expect(config.length).toBeGreaterThan(0));
  act(() => {
    checkout.token = { id: 'tkn_live_1', email: 'otro@ejemplo.test' };
    checkout.culqi?.();
  });
};
const payments = () => sent.filter((s) => s.key === PAY).map((s) => s.body);

beforeEach(() => {
  sent = [];
  results = [];
  config = [];
  failing = false;
  routes = {
    'GET /notices': { data: { unread: 0, items: [] } },
    'GET /purchases': { data: [order], instructions: 'Yape al 999 888 777' },
    [`GET /purchases/${ID}/online`]: { data: form },
  };
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  // Los programas de Culqi no se descargan: se imita que cargaron, o que no
  vi.spyOn(document.head, 'append').mockImplementation((...nodes) => {
    const script = nodes[0] as HTMLScriptElement;
    setTimeout(() => (failing ? script.onerror?.('') : script.onload?.(new Event('load'))));
  });
  window.CulqiCheckout = class {
    constructor(key: string, how: unknown) {
      config.push(key, how);
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      checkout = this;
    }
    open() {}
    close() {}
  };
  window.Culqi3DS = {
    publicKey: '',
    settings: null,
    options: null,
    generateDevice: () => Promise.resolve('equipo-1'),
    initAuthentication: vi.fn(),
    reset: vi.fn(),
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').split('?')[0] ?? ''}`;
    sent.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : null });
    if (key === PAY || key === 'POST /sales/online/test') {
      const next = results.shift();
      if (typeof next === 'number')
        return next === 0
          ? Promise.reject(new TypeError('sin conexión'))
          : Promise.resolve(
              new Response(JSON.stringify({ code: 'TOO_MANY', message: 'Espera un rato.' }), {
                status: next,
              }),
            );
      return Promise.resolve(new Response(JSON.stringify({ data: next })));
    }
    const found = routes[key];
    return Promise.resolve(
      new Response(JSON.stringify(found ?? {}), { status: found === undefined ? 404 : 200 }),
    );
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('en «Mis compras» se ofrece pagar en línea, y mientras se comprueba no se ofrece nada', async () => {
  open('STUDENT', '/catalogo/compras');
  const link = await screen.findByRole('link', { name: 'Pagar con tarjeta o Yape' });
  expect(link).toHaveAttribute('href', `/catalogo/pagar/${ID}`);
  expect(screen.getByText('O paga de otra forma')).toBeVisible();
  cleanup();

  routes['GET /purchases'] = {
    data: [{ ...order, online: false, checking: true }],
    instructions: null,
  };
  open('STUDENT', '/catalogo/compras');
  expect(await screen.findByText('Comprobando tu pago')).toBeVisible();
  expect(screen.getByText(/No pagues otra vez/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Ya pagué' })).toBeNull();
});

it('paga y ofrece entrar al curso; el monto no lo manda el navegador', async () => {
  results = [{ status: 'PAID', message: null }];
  open('STUDENT', `/catalogo/pagar/${ID}`);
  await fill();
  expect(await screen.findByText('Pago hecho')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Entrar al curso' })).toHaveAttribute(
    'href',
    '/cursos/c1',
  );
  expect(config[0]).toBe('pk_live_inventada');
  expect(config[1]).toMatchObject({ settings: { amount: 12050, currency: 'PEN' } });
  expect(payments()).toEqual([
    { source: 'tkn_live_1', email: 'otro@ejemplo.test', device: 'equipo-1' },
  ]);
  expect(screen.queryByRole('button', { name: /^Pagar S/ })).toBeNull();
});

it('si el banco pide comprobar quién paga, cobra después de su respuesta', async () => {
  results = [
    { status: 'CHALLENGE', message: null },
    { status: 'PAID', message: null },
  ];
  open('STUDENT', `/catalogo/pagar/${ID}`);
  await fill();
  expect(await screen.findByText(/Tu banco quiere comprobar/)).toBeVisible();
  const answer = { eci: '05', xid: 'x', cavv: 'c', protocolVersion: '2.2.0' };
  act(() => {
    // De otro sitio no se acepta
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: 'https://malo.test',
        data: { parameters3DS: { eci: '00' } },
      }),
    );
    window.dispatchEvent(
      new MessageEvent('message', { origin: location.origin, data: { parameters3DS: answer } }),
    );
  });
  expect(await screen.findByText('Pago hecho')).toBeVisible();
  expect(payments()[1]).toMatchObject({
    source: 'tkn_live_1',
    challenge: { ...answer, directoryServerTransactionId: null },
  });
});

it('si el banco no pudo comprobar quién es, no se cobra', async () => {
  results = [{ status: 'CHALLENGE', message: null }];
  open('STUDENT', `/catalogo/pagar/${ID}`);
  await fill();
  await screen.findByText(/Tu banco quiere comprobar/);
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: location.origin,
        data: { parameters3DS: null, error: 'x', loading: false },
      }),
    );
  });
  expect(await screen.findByRole('alert')).toHaveTextContent('no se cobró nada');
  expect(payments()).toHaveLength(1);
});

it.each([
  ['el banco no aceptó', { status: 'FAILED', message: 'Sin fondos.' } as const, 'Sin fondos.'],
  ['fueron muchos intentos', 429, 'Espera un rato.'],
])('dice qué pasó cuando %s y deja intentar otra vez', async (_, result, says) => {
  results = [result];
  open('STUDENT', `/catalogo/pagar/${ID}`);
  await fill();
  expect(await screen.findByRole('alert')).toHaveTextContent(says);
  expect(screen.getByRole('button', { name: /^Pagar S/ })).toBeEnabled();
});

it.each([
  ['Culqi no contestó', { status: 'UNKNOWN', message: null } as const],
  ['se cortó la conexión', 0],
])('cuando %s no deja pagar otra vez', async (_, result) => {
  results = [result];
  open('STUDENT', `/catalogo/pagar/${ID}`);
  await fill();
  expect(await screen.findByText('Todavía no sabemos si se cobró')).toBeVisible();
  expect(screen.queryByRole('button', { name: /^Pagar S/ })).toBeNull();
});

it('si el formulario de Culqi no carga, se puede volver a intentar', async () => {
  // Aparte: los programas ya cargados se recuerdan mientras la página está abierta
  vi.resetModules();
  const { openForm } = await import('./checkout');
  const on = { token: vi.fn(), error: vi.fn() };
  failing = true;
  await expect(openForm(form, on)).rejects.toThrow();
  failing = false;
  await expect(openForm(form, on)).resolves.toBeUndefined();
});

it('la institución conecta su cuenta y la llave privada no vuelve a verse', async () => {
  routes['GET /sales/offers'] = {
    data: [],
    bundles: [],
    instructions: null,
    overdue: 'NO_CUT',
    may_pause: true,
  };
  routes['GET /sales/online'] = { data: null };
  routes['PUT /sales/online'] = {
    data: {
      public_key: 'pk_test_abc',
      secret_last: 'wxyz',
      live: false,
      connected_at: '2026-12-23 15:00:00+00',
    },
  };
  open('COORDINATOR', '/ventas/precios');
  const secret = await screen.findByLabelText('Llave privada');
  expect(secret).toHaveAttribute('type', 'password');
  await userEvent.type(screen.getByLabelText('Llave pública'), 'pk_test_abc');
  await userEvent.type(secret, 'sk_test_secreta_wxyz');
  await userEvent.click(screen.getByRole('button', { name: 'Conectar' }));
  expect(await screen.findByText('En prueba')).toBeVisible();
  expect(screen.getByText(/terminada en wxyz/)).toBeVisible();
  expect(document.body.innerHTML).not.toContain('sk_test_secreta');
  expect(screen.getByRole('link', { name: 'Hacer un pago de prueba' })).toHaveAttribute(
    'href',
    '/ventas/prueba-de-pago',
  );

  routes['DELETE /sales/online'] = { data: null };
  await userEvent.click(screen.getByRole('button', { name: 'Desconectar' }));
  await userEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Desconectar' }),
  );
  expect(await screen.findByLabelText('Llave privada')).toHaveValue('');
});

it('el pago de prueba dice si funciona, y con llaves reales no existe', async () => {
  const account = {
    public_key: 'pk_test_abc',
    secret_last: 'wxyz',
    live: false,
    connected_at: 'x',
  };
  routes['GET /sales/online'] = { data: account };
  results = [{ status: 'PAID', message: null }];
  open('COORDINATOR', '/ventas/prueba-de-pago');
  await fill();
  expect(await screen.findByText('Funciona. No se cobró nada.')).toBeVisible();
  cleanup();

  routes['GET /sales/online'] = { data: { ...account, live: true } };
  open('COORDINATOR', '/ventas/prueba-de-pago');
  expect(await screen.findByText(/ya puede pagar/)).toBeVisible();
  expect(screen.queryByRole('button', { name: /^Pagar S/ })).toBeNull();
});
