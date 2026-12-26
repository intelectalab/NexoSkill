import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Me } from '../institution/api';
import { itemFor, menuOf } from '../institution/menus';
import { PLAIN } from '../template';
import type { OpenTicket, TeamVisit } from './api';
import { wordsOf } from './Ask';
import { VISIT_SCREENS } from './visit';
import { VisitAnswer, VisitState } from './VisitAsk';
import { VisitBand } from './VisitBand';

const json = (data: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify({ data }), { status }));
const fetching = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
beforeEach(() => {
  fetching.mockReset();
  vi.stubGlobal('fetch', fetching);
  HTMLDialogElement.prototype.showModal = vi.fn();
  HTMLDialogElement.prototype.close = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const ticket: OpenTicket = {
  id: 't1',
  code: 'TK-0001',
  subject: 'No veo mis cursos',
  topic: 'OTHER',
  status: 'WAITING',
  unread: false,
  at: '2026-12-26T10:00:00Z',
  area: 'Técnica',
  course: null,
  browser: null,
  rating: null,
  can_write: true,
  answer_hours: null,
  messages: [],
  visit: { who: 'Diego Ramos', reason: 'Revisar tus cursos', state: 'WAITING', until: null },
};

it('quien mira para ayudar solo tiene las pantallas permitidas, sin personas ni notas', () => {
  const me = { role: 'COORDINATOR' as const, permissions: null } satisfies Partial<Me>;
  const paths = menuOf(me, { ...PLAIN, off: [], visiting: true }).map((i) => i.path);
  expect(paths.length).toBeGreaterThan(5);
  expect(paths.filter((p) => !VISIT_SCREENS.includes(p))).toEqual([]);
  expect(paths).not.toContain('/alumnos');
  for (const path of paths) expect(itemFor(me, path, { ...PLAIN, visiting: true }).path).toBe(path);
  expect(itemFor(me, '/alumnos', { ...PLAIN, visiting: true }).path).toBe('/cursos');
});

it('la institución ve quién lo pide y para qué, y decide', async () => {
  const sent = vi.fn();
  fetching.mockImplementation(() => json(ticket));
  render(<VisitAnswer ticket={ticket} onSent={sent} />);
  expect(screen.getByText('Diego Ramos, de NexoSkill, pide ver tu aula')).toBeInTheDocument();
  expect(screen.getByText('Revisar tus cursos')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Dejar que la vea' }));
  expect(sent).toHaveBeenCalled();
  expect(fetching.mock.calls[0]?.[1]?.body).toBe('{"accept":true}');
});

it('mientras está abierta se puede cortar', async () => {
  fetching.mockImplementation(() => json(ticket));
  const visit = { ...ticket.visit, state: 'OPEN', until: '2026-12-26T11:00:00Z' } as const;
  render(<VisitAnswer ticket={{ ...ticket, visit } as OpenTicket} onSent={() => undefined} />);
  await userEvent.click(screen.getByRole('button', { name: 'Cortar ahora' }));
  expect(fetching.mock.calls[0]?.[1]?.method).toBe('DELETE');
});

it('el equipo entra solo si se lo permitieron y si lo pidió esa persona', async () => {
  const visit: TeamVisit = {
    who: 'Diego Ramos',
    reason: 'x',
    state: 'OPEN',
    until: '2026-12-26T11:00:00Z',
    mine: false,
    asked_at: '2026-12-26T10:00:00Z',
  };
  fetching.mockImplementation(() => json(visit));
  const { unmount } = render(<VisitState id="t1" asking={false} onClose={() => undefined} />);
  expect(await screen.findByText('Diego Ramos puede ver su aula.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Ver su aula' })).toBeNull();
  unmount();
  fetching.mockImplementation(() => json({ ...visit, mine: true }));
  render(<VisitState id="t1" asking={false} onClose={() => undefined} />);
  expect(await screen.findByRole('button', { name: 'Ver su aula' })).toBeInTheDocument();
});

it('la franja dice cuánto queda y saca a quien mira si cortan la visita', async () => {
  vi.useFakeTimers({ now: Date.parse('2026-12-26T10:20:00Z') });
  fetching.mockImplementation(() => json(null));
  const leave = vi.fn();
  render(<VisitBand until="2026-12-26T11:00:00Z" name="Colegio Sol" onLeave={leave} />);
  expect(screen.getByRole('region', { name: 'Visita de soporte' })).toHaveTextContent(
    'Estás viendo el aula de Colegio Sol. Solo puedes mirar. Quedan 40 minutos.',
  );
  await vi.advanceTimersByTimeAsync(15_000);
  expect(leave).toHaveBeenCalled();
});

it('al elevar un ticket no viajan sus imágenes ni sus archivos', () => {
  const id = '01a2b429-6450-77ae-ad30-8342ecf61f3a';
  expect(
    wordsOf(
      `No abre el video.\n\n![Mi DNI](imagen:${id})\n\n[[archivo:${id}|notas.pdf]]\n\nGracias`,
    ),
  ).toBe('No abre el video.\n\nGracias');
});
