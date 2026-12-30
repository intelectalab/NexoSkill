import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { request } from '../http';
import { PLAIN, TemplateContext } from '../template';
import type { LearnCourse, LearnItem } from './api';
import { CourseView, ItemView, LearnerContent } from './Learn';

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
/** Si el curso da certificado o no: lo segundo es lo normal, y entonces no se le menciona al alumno. */
let gives = true;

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
    gives_certificate: gives,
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
    if (url.endsWith('/attendance') || url.endsWith('/live-games'))
      return new Promise(() => undefined);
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
  await userEvent.click(await screen.findByRole('button', { name: 'Terminar el módulo' }));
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

it('si el curso no da certificado, no se lo nombra al terminar', async () => {
  gives = false;
  done = ['a', 'b'];
  open('c');
  await userEvent.click(await screen.findByRole('button', { name: 'Marcar como terminado' }));
  expect(await screen.findByText('Terminaste el curso «Ofimática»')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Ver mis certificados' })).toBeNull();
  expect(screen.queryByText(/Mis certificados/)).toBeNull();
  gives = true;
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

it('a su ritmo, cada módulo es una caja con un solo botón o con lo que falta para abrirla', async () => {
  const lock = { reason: 'TRIAL' } as const;
  const previous = { reason: 'PREVIOUS', item: 'Hojas', percent: 60 } as const;
  const shown: LearnCourse = {
    ...course([]),
    mode: 'SELF',
    sections: [
      { id: 's1', title: 'Textos', items: [step('a', { done: true })], module: { reason: 'DONE' } },
      { id: 's2', title: 'Hojas', items: [step('b', { done: true }), step('c')], module: null },
      { id: 's3', title: 'Redes', items: [step('d', { lock: previous })], module: previous },
      {
        id: 's4',
        title: 'Datos',
        items: [step('e', { lock })],
        earn: { item: 'Redes', percent: 70 },
      },
    ],
  };
  render(
    <TemplateContext value={{ ...PLAIN, off: [] }}>
      <LearnerContent course={shown} />
    </TemplateContext>,
  );
  const box = (title: string) =>
    within(screen.getByRole('heading', { name: title }).closest('li') as HTMLElement);
  expect(box('Textos').getByText('Aprobado')).toBeInTheDocument();
  expect(box('Textos').getAllByRole('button')).toHaveLength(1);
  expect(box('Textos').getByRole('button', { name: 'Repasar: Textos' })).toBeInTheDocument();
  expect(box('Redes').getByText(/Se abre al aprobar «Hojas» con 60/)).toBeInTheDocument();
  expect(box('Redes').queryByRole('button')).toBeNull();
  expect(
    box('Datos').getByText(/Se abre gratis al aprobar «Redes» con 70.*o al comprar/),
  ).toBeInTheDocument();
  expect(box('Datos').getByRole('link', { name: 'Comprar: Datos' })).toHaveAttribute(
    'href',
    '/catalogo',
  );
  // Sigue por lo primero que le falta
  await userEvent.click(box('Hojas').getByRole('button', { name: 'Continuar: Hojas' }));
  expect(location.pathname).toBe('/cursos/c1/c');
});
