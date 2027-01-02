import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { FamilyPages } from './FamilyPages';

const counts = { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0, percent: null };
let news: boolean | null;
const sent: { key: string; body: unknown }[] = [];

beforeEach(() => {
  sent.length = 0;
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
    const path = url.replace('/api/v1', '').split('?')[0] ?? '';
    if (init.method === 'PUT') {
      const body = JSON.parse(init.body as string) as { on: boolean };
      sent.push({ key: path, body });
      news = body.on;
    }
    const luis = { id: 'l', first_name: 'Luis', last_name: 'Rojas', relationship: 'MADRE' };
    const data = path.includes('/attendance')
      ? { total: counts, courses: [], days: [], news }
      : path === '/family'
        ? { children: [luis], waiting: 0 }
        : [];
    return Promise.resolve(Response.json({ data }));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('cada familiar apaga los avisos de ese hijo, aunque todavía no haya listas', async () => {
  news = true;
  render(<FamilyPages name="Rosa" page="/asistencia" courseId={undefined} />);
  const button = await screen.findByRole('switch', {
    name: 'Avisarme cuando Luis Rojas llega o falta',
  });
  expect(button).toBeChecked();
  await userEvent.click(button);
  await waitFor(() => expect(button).not.toBeChecked());
  expect(sent).toEqual([{ key: '/family/l/attendance/news', body: { on: false } }]);
});

it('si la institución no manda avisos, no hay nada que apagar', async () => {
  news = null;
  render(<FamilyPages name="Rosa" page="/asistencia" courseId={undefined} />);
  expect(await screen.findByText('Todavía no pasaron lista en sus cursos.')).toBeVisible();
  expect(screen.queryByRole('switch')).toBeNull();
});
