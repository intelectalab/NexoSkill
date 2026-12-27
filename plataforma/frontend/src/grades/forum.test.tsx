import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Forum } from '../participation/Forum';
import type { ForumBoard } from './api';

const json = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200 });
const calls: { key: string; body: unknown }[] = [];
let routes: Record<string, unknown>;
const board = (ana: Partial<ForumBoard['people'][number]> = {}): ForumBoard => ({
  scale: { letters: [], max: 20, pass: '11' },
  people: [
    { id: 'ana', name: 'Ana', messages: 1, state: 'REVIEW', grade: null, changed: false, ...ana },
    { id: 'beto', name: 'Beto', messages: 0, state: 'NONE', grade: null, changed: false },
  ],
});
const forum = { text: '', attach: false, open: true, more: false, topics: [], graded: true };

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '')}`;
    calls.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : null });
    return key in routes
      ? Promise.resolve(json(routes[key]))
      : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('el docente abre a quien espera nota, lee todo lo suyo y lo califica', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /courses/c/forum/i': { ...forum, staff: true },
    'GET /courses/c/forum-grades/i': board(),
    'GET /courses/c/forum-grades/i/ana': {
      id: 'ana',
      grade: '',
      feedback: '',
      messages: [
        {
          topic: 't',
          title: null,
          body: 'Estoy de acuerdo',
          at: '2026-12-01T10:00:00Z',
          reply: false,
        },
      ],
    },
    'PUT /courses/c/forum-grades/i/ana': board({ state: 'DONE', grade: '16' }),
  };
  history.replaceState(null, '', '/cursos/c/i');
  render(<Forum courseId="c" itemId="i" />);
  await user.click(await screen.findByRole('link', { name: 'Calificar el foro' }));
  expect(await screen.findByText('1 persona escribió y espera su nota.')).toBeInTheDocument();
  await user.click(screen.getByRole('link', { name: /^Ana/ }));
  expect(await screen.findByText('Estoy de acuerdo')).toBeInTheDocument();
  await user.type(screen.getByLabelText('Nota'), '16');
  await user.click(screen.getByRole('button', { name: 'Poner nota y seguir' }));
  // No queda nadie esperando: vuelve a la lista
  expect(await screen.findByText('Estás al día: nadie espera su nota.')).toBeInTheDocument();
  expect(calls.at(-1)?.body).toEqual({ grade: '16', feedback: '' });
});

it('el alumno ve en su foro la nota y el comentario', async () => {
  routes = {
    'GET /courses/c/forum/i': { ...forum, staff: false },
    'GET /learn/courses/c/forum-grades/i': {
      grade: '16 de 20',
      feedback: 'Buen aporte',
      waiting: false,
    },
  };
  history.replaceState(null, '', '/cursos/c/i');
  render(<Forum courseId="c" itemId="i" />);
  expect(await screen.findByText('16 de 20')).toBeInTheDocument();
  expect(screen.getByText('Buen aporte')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('link', { name: 'Calificar el foro' })).toBeNull());
});
