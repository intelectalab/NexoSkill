import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { EntryNotice } from './EntryNotice';

const calls: string[] = [];
beforeEach(() => {
  calls.length = 0;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '')}`;
    calls.push(key);
    const at = '2026-12-29T15:00:00Z';
    return Promise.resolve(
      key.startsWith('GET')
        ? new Response(
            JSON.stringify({
              data: [
                { id: 'a', title: 'Simulacro', body: 'Salgan **en orden**.', at, ack: true },
                { id: 'b', title: 'Feriado', body: 'No hay clases.', at, ack: false },
              ],
            }),
          )
        : new Response(null, { status: 204 }),
    );
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('salen de uno en uno; la familia confirma con su botón, y cerrar no confirma', async () => {
  render(<EntryNotice />);
  expect(await screen.findByRole('dialog', { name: 'Simulacro' })).toHaveTextContent('en orden');
  expect(screen.queryByText(/\*\*/)).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Enterado' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Entendido' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(calls.slice(1).sort()).toEqual([
    'POST /announcements/a/ack',
    'POST /announcements/a/close',
    'POST /announcements/b/close',
  ]);
});
