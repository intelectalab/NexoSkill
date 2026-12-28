import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import { Bell } from './Bell';

afterEach(cleanup);

it('un aviso de un tipo sin dibujo propio también se abre', async () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  const items = ['CREDITS', 'PLAN', 'QUESTIONS', 'OTRO'].map((kind) => ({
    id: kind,
    kind,
    title: `Aviso ${kind}`,
    body: 'x',
    path: '/',
    at: '2026-12-28T10:00:00Z',
    read: false,
  }));
  vi.stubGlobal('fetch', () =>
    Promise.resolve(new Response(JSON.stringify({ data: { unread: 4, items } }))),
  );
  const user = userEvent.setup();
  render(<Bell />);
  await user.click(screen.getByRole('button'));
  expect(await screen.findByText('Aviso CREDITS')).toBeInTheDocument();
  expect(screen.getByText('Aviso OTRO')).toBeInTheDocument();
});
