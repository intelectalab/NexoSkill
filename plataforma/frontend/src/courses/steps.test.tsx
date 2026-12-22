import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { request } from '../http';
import type { LearnCourse, LearnItem } from './api';
import { CourseView, ItemView } from './Learn';

const step = (id: string, more: Partial<LearnItem> = {}): LearnItem => ({
  id,
  type: 'TEXT',
  title: `Paso ${id}`,
  required: true,
  completion: 'MANUAL',
  done: false,
  lock: null,
  text: null,
  ...more,
});
const course = (done: string[]): LearnCourse => {
  const at = (id: string, after?: string) =>
    step(id, {
      done: done.includes(id),
      lock:
        after === undefined || done.includes(after)
          ? null
          : { reason: 'AFTER', item: `Paso ${after}` },
    });
  return {
    id: 'c1',
    title: 'Ofimática',
    summary: null,
    level: null,
    progress: Math.round((done.length / 3) * 100),
    sections: [
      { id: 's1', title: 'Textos', items: [step('x', { type: 'LABEL' }), at('a'), at('b', 'a')] },
      { id: 's2', title: 'Hojas', items: [at('c', 'b')] },
    ],
  };
};

let done: string[];
beforeEach(() => {
  done = [];
  history.replaceState(null, '', '/');
  vi.stubGlobal('scrollTo', () => undefined);
  vi.stubGlobal('fetch', (url: string, { method }: RequestInit) => {
    if (url.endsWith('/attendance')) return new Promise(() => undefined);
    const [, id = '', mark] = /items\/(\w+)(\/done)?/.exec(url) ?? [];
    if (method === 'POST' && (mark || url.endsWith('/responder'))) done.push(id || 'a');
    const data =
      id && !mark
        ? {
            id,
            level: null,
            type: 'TEXT',
            title: `Paso ${id}`,
            completion: 'MANUAL',
            done: done.includes(id),
            content: { text: 'Hola' },
          }
        : course(done);
    return Promise.resolve(new Response(JSON.stringify({ data })));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const open = (id: string) => render(<ItemView key={id} courseId="c1" itemId={id} />);

it('al terminar un paso pasa al siguiente de la sección', async () => {
  open('a');
  expect(await screen.findByText('Paso 1 de 2')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Anterior' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Terminar y seguir' }));
  await waitFor(() => expect(location.pathname).toBe('/cursos/c1/b'));
});

it('al terminar la sección lo dice y ofrece la siguiente', async () => {
  done = ['a'];
  open('b');
  await userEvent.click(await screen.findByRole('button', { name: 'Terminar la sección' }));
  expect(await screen.findByText('Terminaste «Textos»')).toBeInTheDocument();
  expect(location.pathname).toBe('/');
  await userEvent.click(screen.getByRole('link', { name: 'Pasar a «Hojas»' }));
  expect(location.pathname).toBe('/cursos/c1/c');
});

it('al final del curso lleva a los certificados', async () => {
  done = ['a', 'b'];
  open('c');
  await userEvent.click(await screen.findByRole('button', { name: 'Marcar como terminado' }));
  expect(await screen.findByText('Terminaste el curso «Ofimática»')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Ver mis certificados' }));
  expect(location.pathname).toBe('/certificados');
});

it('si salteó algo, le dice qué falta', async () => {
  done = ['b'];
  open('b');
  expect(await screen.findByText('Te falta para terminar «Textos»')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Paso a' })).toHaveAttribute('href', '/cursos/c1/a');
  expect(screen.queryByText('Terminaste «Textos»')).toBeNull();
});

it('lo que se completa dentro de la lección abre lo que sigue', async () => {
  open('a');
  await screen.findByText('Paso 1 de 2');
  await request('POST', '/algo/responder', {});
  expect(await screen.findByRole('link', { name: 'Siguiente: Paso b' })).toBeInTheDocument();
});

it('desde el curso se empieza o se sigue donde se quedó', async () => {
  const { unmount } = render(<CourseView id="c1" />);
  expect(await screen.findByRole('button', { name: 'Empezar el curso' })).toBeInTheDocument();
  expect(screen.getByText('0 de 2')).toBeInTheDocument();
  unmount();
  done = ['a'];
  render(<CourseView id="c1" />);
  await userEvent.click(await screen.findByRole('button', { name: 'Continuar con «Paso b»' }));
  expect(location.pathname).toBe('/cursos/c1/b');
});
