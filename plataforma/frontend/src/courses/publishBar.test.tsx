import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Permissions } from '../permissions';
import type { Draft } from './api';
import { Setup } from './setup/Setup';

const calls: { key: string; body: unknown }[] = [];
const whole = {
  id: 'c1',
  title: 'Costura',
  short_name: 'COS',
  summary: 'Aprende a coser',
  cover: { background: 'WHITE', image: null, elements: [] },
  sequential: false,
  level: null,
  version: null as number | null,
  published_at: null,
  has_changes: true,
  mode: 'SELF',
  after_end: 'DAYS',
  after_days: 90,
  teachers: [{ id: 't', first_name: 'Rosa', last_name: 'Quiroz' }],
  can_choose_teachers: false,
  sections: [{ id: 's1', title: 'Unidad 1', items: [{ id: 'i', type: 'TEXT', title: 'Hola' }] }],
};
let saved: Record<string, unknown>;
let refuse = false;

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  calls.length = 0;
  refuse = false;
  saved = whole;
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').split('?')[0] ?? ''}`;
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    if (init.method === 'PUT') calls.push({ key, body });
    const answer = (data: unknown, status = 200) =>
      Promise.resolve(new Response(JSON.stringify(data), { status }));
    if (key === 'PUT /courses/c1/visible') {
      if (refuse)
        return answer({ message: 'No se pudo', errors: { publish: ['Falta el video.'] } }, 422);
      saved = { ...saved, version: 1 };
    } else if (init.method === 'PUT') saved = { ...saved, ...(body as object) };
    if (key === 'GET /courses') return answer({ data: [], categories: [] });
    if (key === 'GET /course-code') return answer({ data: { taken: false, free: null } });
    return answer({ data: key.includes('/courses/c1') ? saved : [] });
  });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function Settings() {
  const [course, setCourse] = useState(() => saved as unknown as Draft);
  return <Setup course={course} onSaved={(next) => setCourse({ ...course, ...next })} />;
}

it('sin nada que falte, «Publicar» arriba guarda lo escrito y lo muestra en un toque', async () => {
  render(<Settings />);
  await userEvent.type(await screen.findByLabelText('Nombre del curso'), ' I');
  await userEvent.click(screen.getByRole('button', { name: 'Publicar' }));
  await waitFor(() =>
    expect(calls).toEqual([
      { key: 'PUT /courses/c1', body: { title: 'Costura I' } },
      { key: 'PUT /courses/c1/visible', body: { visible: true } },
    ]),
  );
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Publicar' })).toBeNull());
  expect(screen.getByRole('switch', { name: 'Visible para los alumnos' })).toBeChecked();
});

it('si falta algo, lleva a la lista; desde ahí se publica igual', async () => {
  saved = { ...whole, summary: null };
  render(<Settings />);
  await userEvent.click(await screen.findByRole('button', { name: 'Publicar · falta 1' }));
  expect(screen.getByText('La presentación')).toBeVisible();
  expect(calls).toEqual([]);
  await userEvent.click(screen.getByRole('button', { name: 'Publicar así' }));
  await waitFor(() => expect(calls.at(-1)?.key).toBe('PUT /courses/c1/visible'));
});

it('si no se pudo, dice por qué; y quien no puede publicar no ve el botón', async () => {
  refuse = true;
  const { unmount } = render(<Settings />);
  await userEvent.click(await screen.findByRole('button', { name: 'Publicar' }));
  expect(await screen.findByText('Falta el video.')).toBeVisible();
  unmount();
  render(
    <Permissions value={['courses.edit']}>
      <Settings />
    </Permissions>,
  );
  await screen.findByLabelText('Nombre del curso');
  expect(screen.queryByRole('button', { name: /Publicar/ })).toBeNull();
});
