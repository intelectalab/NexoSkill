import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { LatestNews, NewsList } from '../support/news';
import { PlatformApp } from './PlatformApp';

const json = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status });
const coupon = {
  id: 'k1',
  code: 'MARZO20',
  percent: 20,
  max_uses: 10,
  used: 3,
  starts_on: '2027-03-01',
  ends_on: '2027-03-31',
  active: true,
  state: 'LIVE',
};
const item = {
  id: 'n1',
  title: 'Tarjetas',
  body: 'Ya se imprimen.',
  visible: true,
  at: '2027-03-01T15:00:00Z',
};
let permissions: string[];
let routes: Record<string, () => Response>;
const calls: { key: string; body: unknown }[] = [];

beforeEach(() => {
  calls.length = 0;
  localStorage.clear();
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

it('crea un cupón; quien solo cobra los mira', async () => {
  permissions = ['plans'];
  routes = {
    'GET /plan-coupons': () => json([]),
    'POST /plan-coupons': () => json([coupon], 201),
  };
  history.replaceState(null, '', '/cupones');
  render(<PlatformApp />);
  await userEvent.click(await screen.findByRole('button', { name: 'Crear un cupón' }));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.type(dialog.getByLabelText(/^Código/), 'marzo20');
  await userEvent.type(dialog.getByLabelText('Hasta'), '2027-03-31');
  await userEvent.click(dialog.getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByText('Usado 3 de 10 veces')).toBeInTheDocument();
  expect(calls.at(-1)?.body).toMatchObject({ code: 'marzo20', percent: '10', active: true });
  cleanup();

  permissions = ['billing'];
  routes = { 'GET /plan-coupons': () => json([{ ...coupon, state: 'USED_UP' }]) };
  render(<PlatformApp />);
  expect(await screen.findByText('Agotado')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Cambiar/ })).toBeNull();
});

it('escribe una novedad y la elimina', async () => {
  permissions = ['site'];
  routes = {
    'GET /news': () => json([]),
    'POST /news': () => json([item], 201),
    'DELETE /news/n1': () => json([]),
  };
  history.replaceState(null, '', '/novedades');
  render(<PlatformApp />);
  await userEvent.click(await screen.findByRole('button', { name: 'Escribir una novedad' }));
  await userEvent.type(screen.getByLabelText('Título'), 'Tarjetas');
  await userEvent.type(screen.getByLabelText('Qué cambió y para qué sirve'), 'Ya se imprimen.');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Eliminar: Tarjetas' }));
  await userEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Eliminar' }),
  );
  expect(await screen.findByText('Todavía no hay novedades.')).toBeInTheDocument();
});

it('la última novedad se cierra y no vuelve; en la Ayuda siguen todas', async () => {
  routes = { 'GET /news': () => json([item]) };
  render(<LatestNews />);
  await userEvent.click(await screen.findByRole('button', { name: /ocultar esta novedad/ }));
  expect(screen.queryByText('Tarjetas')).toBeNull();
  cleanup();
  render(
    <>
      <LatestNews />
      <NewsList />
    </>,
  );
  expect(await screen.findAllByText('Tarjetas')).toHaveLength(1);
});
