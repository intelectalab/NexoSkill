import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Credits } from './Credits';
import type { CreditDesk } from './creditsApi';

const desk: CreditDesk = {
  ready: false,
  packs: [{ id: 'p1', credits: 100, price: 29, valid_months: 12 }],
  tariffs: { QUESTION: 1, SHORT: 2, MEDIUM: 3, LONG: 5, OUTLINE: 1 },
  config: { plan_valid_months: 1, daily_usd: 20, daily_free_usd: 5, storage_gb_usd: null },
  today_usd: 0,
  today_free_usd: 0,
  month_usd: 0,
  month_credits: 0,
  purchases: [
    {
      id: 'c1',
      client: 'Colegio San Martín',
      credits: 100,
      amount: 29,
      status: 'PENDING',
      method: null,
      reference: null,
      note: null,
      created_at: '2026-12-26T10:00:00Z',
      paid_at: null,
      remaining: null,
    },
  ],
  clients: [{ id: 't1', name: 'Colegio San Martín', balance: 0, used: 0, usd: 0 }],
};
const sent: [string, unknown][] = [];

beforeEach(() => {
  sent.length = 0;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const at = `${init.method ?? 'GET'} ${url.replace(/^.*\/api\/v1/, '')}`;
    sent.push([at, typeof init.body === 'string' ? JSON.parse(init.body) : null]);
    return Promise.resolve(new Response(JSON.stringify({ data: desk }), { status: 200 }));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('avisa que falta la llave y confirma un pago con su número de operación', async () => {
  render(<Credits sets charges />);
  expect(await screen.findByText(/falta poner la llave/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar el pago de Colegio San Martín' }));
  fireEvent.change(screen.getByLabelText('Número de operación'), { target: { value: '88123' } });
  fireEvent.click(screen.getByText('Confirmar pago', { selector: 'dialog button' }));
  await waitFor(() =>
    expect(sent.at(-1)).toEqual([
      'POST /platform/credits/purchases/c1/confirm',
      { method: 'YAPE', reference: '88123' },
    ]),
  );
});

it('quien solo cobra no cambia precios, y quien solo define precios no cobra', async () => {
  const { unmount } = render(<Credits sets={false} charges />);
  expect(await screen.findByText('Dar créditos')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull();
  unmount();
  render(<Credits sets charges={false} />);
  expect(await screen.findByRole('button', { name: 'Guardar' })).toBeTruthy();
  expect(screen.queryByText('Dar créditos')).toBeNull();
});
