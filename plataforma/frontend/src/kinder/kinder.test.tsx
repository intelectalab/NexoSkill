import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Areas } from './Areas';
import { DayAgenda } from './DayAgenda';

const kid = { id: 'k', name: 'Killa Ríos' };
const sheet = {
  day: '2026-12-21',
  today: '2026-12-21',
  sent_at: null as string | null,
  saved: false,
  absent: 1,
  students: [{ ...kid, ate: 'ALL', rested: true, mood: 'HAPPY', note: '' }],
};
let sent: { path: string; body: Record<string, unknown> }[];

beforeEach(() => {
  sent = [];
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const path = url.replace('/api/v1', '');
    if (init.method === 'PUT')
      sent.push({ path, body: JSON.parse(String(init.body)) as Record<string, unknown> });
    const data = path.includes('/areas')
      ? [{ ...kid, levels: sent.length > 0 ? sent[0]?.body.levels : {}, comment: '' }]
      : { ...sheet, sent_at: sent.some((s) => s.body.send) ? '2026-12-21T20:00:00Z' : null };
    return Promise.resolve(new Response(JSON.stringify({ data })));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('guardar la agenda no la envía, y enviarla sí', async () => {
  render(<DayAgenda courseId="c" />);
  await userEvent.click(await screen.findByRole('radio', { name: 'Poco' }));
  expect(screen.getByText('Un niño faltó: no lleva agenda.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByText(/todavía no lo ven/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Enviar a las familias' }));
  expect(await screen.findByText(/Las familias ya pueden verla/)).toBeInTheDocument();
  expect(sent.map((s) => s.body.send)).toEqual([false, true]);
  expect(sent[0]?.body.notes).toEqual([
    { student_id: 'k', ate: 'SOME', rested: true, mood: 'HAPPY', note: '' },
  ]);
  expect(screen.queryByRole('button', { name: 'Enviar a las familias' })).not.toBeInTheDocument();
});

it('marca un área y deja las demás sin marcar', async () => {
  render(<Areas courseId="c" />);
  await userEvent.click(await screen.findByRole('button', { name: 'Marcar: Killa Ríos' }));
  const math = screen.getByRole('group', { name: 'Matemática' });
  await userEvent.click(math.querySelectorAll('input')[2] as HTMLInputElement);
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByText('1 de 5 áreas marcadas')).toBeInTheDocument();
  expect(sent).toEqual([
    { path: '/courses/c/areas/k', body: { levels: { MATH: 'ACHIEVED' }, comment: '' } },
  ]);
});
