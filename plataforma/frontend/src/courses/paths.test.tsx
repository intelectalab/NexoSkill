import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { toFollow } from '../institution/Today';
import { PLAIN, TemplateContext } from '../template';
import { MyPaths, PathLine } from './MyPaths';
import { Paths } from './Paths';
import type { MyPath, Path } from './pathsApi';

let routes: Record<string, () => unknown>;
let sent: { key: string; body: unknown }[];

const step = (
  id: string,
  title: string,
  state: MyPath['courses'][number]['state'],
  progress = 0,
) => ({
  id,
  title,
  summary: null,
  state,
  progress,
});
const mine = (following: boolean): MyPath => ({
  id: 'r1',
  name: 'Ciencias',
  audience: 'Para quien postula',
  following,
  courses: [
    step('a', 'Álgebra', 'DONE', 100),
    step('b', 'Biología', 'OUT'),
    step('c', 'Cálculo', 'OUT'),
  ],
});
const path: Path = {
  id: 'r1',
  name: 'Ciencias',
  audience: null,
  visible: true,
  followers: 2,
  courses: [
    { id: 'a', title: 'Álgebra', published: true },
    { id: 'b', title: 'Biología', published: false },
  ],
};

beforeEach(() => {
  sent = [];
  routes = {};
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').split('?')[0] ?? ''}`;
    sent.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : null });
    const route = routes[key];
    return route
      ? Promise.resolve(new Response(JSON.stringify(route())))
      : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('el alumno sigue una ruta y ve qué curso le toca y si se vende', async () => {
  routes = {
    'GET /learn/paths': () => ({ data: [mine(false)] }),
    'PUT /learn/paths/r1/following': () => ({ data: [mine(true)] }),
    'GET /catalog': () => ({
      data: [{ id: 'b' }],
      bundles: [],
      plans: [],
      subscription: null,
    }),
  };
  render(
    <TemplateContext value={{ ...PLAIN, off: [] }}>
      <MyPaths />
    </TemplateContext>,
  );
  await userEvent.click(await screen.findByRole('button', { name: 'Seguir esta ruta: Ciencias' }));
  await screen.findByRole('button', { name: 'Dejar de seguirla: Ciencias' });
  expect(screen.getByText('1 de 3 cursos terminados')).toBeInTheDocument();
  const [first, second, third] = screen.getAllByRole('listitem') as [
    HTMLElement,
    HTMLElement,
    HTMLElement,
  ];
  expect(within(first).getByText('Terminado')).toBeInTheDocument();
  expect(second).toHaveAttribute('aria-current', 'step');
  expect(
    await within(second).findByRole('link', { name: 'Ver cómo llevarlo: Biología' }),
  ).toBeInTheDocument();
  expect(within(third).queryByRole('link')).toBeNull();
});

it('donde no se vende, dice a quién pedir el curso', async () => {
  routes = { 'GET /learn/paths': () => ({ data: [mine(true)] }) };
  render(<MyPaths />);
  expect(await screen.findByText('Pide a tu institución que te inscriba.')).toBeInTheDocument();
  expect(sent.map((s) => s.key)).toEqual(['GET /learn/paths']);
});

it('el inicio dice qué le toca, y sin cursos ni ruta le muestra dónde empezar', () => {
  const { rerender, container } = render(<PathLine list={[mine(true)]} starting={false} />);
  expect(screen.getByRole('link')).toHaveTextContent('Te toca Biología');
  rerender(<PathLine list={[mine(false)]} starting />);
  expect(screen.getByRole('link')).toHaveTextContent('¿Por dónde empiezo?');
  rerender(<PathLine list={[mine(false)]} starting={false} />);
  expect(container).toBeEmptyDOMElement();
  rerender(<PathLine list={[]} starting />);
  expect(container).toBeEmptyDOMElement();
});

it('para seguir, el curso de su ruta va antes que los demás', () => {
  const course = (id: string) => ({
    id,
    title: id,
    progress: 0,
    next: { id: 'x', title: 'x', type: 'LINK' as const },
  });
  const now = new Date('2027-03-01T10:00:00');
  expect(toFollow([course('a'), course('b')], [], now, 'b')?.id).toBe('b');
  expect(toFollow([course('a'), course('b')], [], now, 'otro')?.id).toBe('a');
});

it('el administrador cambia el orden, agrega un curso y guarda', async () => {
  routes = {
    'GET /paths': () => ({ data: [path] }),
    'GET /courses': () => ({
      data: [
        { id: 'a', title: 'Álgebra', published: true },
        { id: 'c', title: 'Cálculo', published: true },
      ],
    }),
    'PUT /paths/r1': () => ({ data: [{ ...path, name: 'Ciencias puras' }] }),
  };
  render(<Paths />);
  expect(await screen.findByText('2 alumnos la siguen')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Editar: Ciencias' }));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.click(dialog.getByRole('button', { name: 'Subir Biología' }));
  await userEvent.selectOptions(await dialog.findByLabelText('Agregar un curso'), 'Cálculo');
  await userEvent.click(dialog.getByRole('button', { name: 'Quitar Álgebra' }));
  await userEvent.click(dialog.getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByRole('heading', { name: 'Ciencias puras' })).toBeInTheDocument();
  expect(sent.find((s) => s.key === 'PUT /paths/r1')?.body).toEqual({
    name: 'Ciencias',
    audience: '',
    visible: true,
    courses: ['b', 'c'],
  });
});

it('antes de eliminar una ruta dice qué pasa con quienes la siguen', async () => {
  routes = {
    'GET /paths': () => ({ data: [path] }),
    'DELETE /paths/r1': () => ({ data: [] }),
  };
  render(<Paths />);
  await userEvent.click(await screen.findByRole('button', { name: 'Eliminar: Ciencias' }));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByText(/dejarán de verla/)).toBeInTheDocument();
  await userEvent.click(dialog.getByRole('button', { name: 'Eliminar' }));
  await waitFor(() => expect(screen.getByText(/Todavía no hay rutas/)).toBeInTheDocument());
});
