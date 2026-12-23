import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { InstitutionPage } from '../institution/InstitutionPage';
import { PLAIN, type Template } from '../template';
import { money } from './api';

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
  meta: { total: data.length, page: 1, pages: 1 },
});
const course = (more = {}) => ({
  id: 'c1',
  title: 'Álgebra',
  summary: null,
  cover: null,
  sections: [{ title: 'Unidad 1', items: 3 }],
  price: '1250.50',
  enrolled: false,
  order: null,
  ...more,
});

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
    sent.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : null });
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
  };
  routes['POST /catalog/c1'] = { data: order() };
  routes['GET /purchases'] = { data: [order()], instructions: 'Yape al 999 888 777' };
  open('STUDENT', '/catalogo');
  expect(await screen.findByText('Ya estás en este curso')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Comprar: Álgebra' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('Todavía no se cobra nada');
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
  expect(screen.queryByText('Comprar cursos')).toBeNull();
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
    data: [{ id: 'c1', title: 'Álgebra', price: '120.50', listed: true }],
    instructions: null,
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
  await userEvent.selectOptions(dialog.getByLabelText('Curso'), 'Álgebra');
  expect(dialog.getByLabelText('Cuánto pagó, en soles')).toHaveValue('120.50');
  await userEvent.selectOptions(dialog.getByLabelText('Cómo pagó'), 'Efectivo');
  await userEvent.click(dialog.getByRole('button', { name: 'Registrar venta' }));
  expect(await screen.findByText('Listo. Luis Quispe ya está en «Álgebra».')).toBeVisible();
  expect(body('POST /sales')).toEqual({
    student_id: 'luis',
    course_id: 'c1',
    amount: '120.50',
    method: 'CASH',
    reference: '',
  });
});

it('pone el precio de un curso y cómo se paga', async () => {
  const offers = {
    data: [{ id: 'c1', title: 'Álgebra', price: null, listed: false }],
    instructions: null,
  };
  routes['GET /sales/offers'] = offers;
  routes['PUT /sales/offers/c1'] = offers;
  routes['PUT /sales/instructions'] = offers;
  open('COORDINATOR', '/ventas/precios');
  await userEvent.type(await screen.findByLabelText('Instrucciones para pagar'), 'Yape al 999');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await userEvent.type(screen.getByLabelText(/^Precio de «Álgebra»/), '80');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar: Álgebra' }));
  await waitFor(() => expect(body('PUT /sales/offers/c1')).toEqual({ price: '80', listed: true }));
  expect(body('PUT /sales/instructions')).toEqual({ instructions: 'Yape al 999' });
});

it('quien no tiene el permiso no entra a Ventas', async () => {
  open('COORDINATOR', '/ventas', selling, ['courses.edit']);
  await waitFor(() => expect(location.pathname).toBe('/'));
  expect(sent.some((s) => s.key.startsWith('GET /sales'))).toBe(false);
});
