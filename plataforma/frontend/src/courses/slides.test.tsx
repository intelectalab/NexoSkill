import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { backgrounds, drawing, inks } from '../questions/board/catalog';
import { coverTemplates, slideTemplates } from '../questions/board/lookOnly';
import type { Scene } from '../questions/board/draft';
import { ChildContext } from '../theme/child';
import { CourseEditor } from './CourseEditor';
import { Cover } from './Cover';
import { ItemView } from './Learn';
import { spoken } from '../questions/board/SceneView';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let routes: Record<string, () => Response>;
const calls: { key: string; body: unknown }[] = [];
const sent = (key: string) => calls.filter((c) => c.key === key).at(-1)?.body;

const course = (more: object = {}) => ({
  data: {
    id: 'c1',
    title: 'Animales',
    summary: null,
    sequential: false,
    level: null,
    version: null,
    published_at: null,
    has_changes: true,
    sections: [{ id: 's1', title: 'Unidad 1', items: [] }],
    ...more,
  },
});
const cat = { type: 'drawing', drawing: 'cat', x: 50, y: 50, size: 30, turn: 0 } as const;
const scene = (more: Partial<Scene> = {}): Scene => ({
  background: 'white',
  image: null,
  elements: [cat],
  ...more,
});
const photo = {
  id: 'p',
  ratio: 2,
  url: '/p.webp',
  alt: 'Una selva',
  author: 'Rosa',
  license: 'CC_BY',
  source: 'https://fotos.test/1',
} as const;

beforeEach(() => {
  calls.length = 0;
  Element.prototype.scrollIntoView = () => undefined;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').split('?')[0] ?? ''}`;
    calls.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body });
    const route = routes[key];
    return route ? Promise.resolve(route()) : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
  routes = {
    'GET /courses/c1': () => json(course({ teachers: [], can_choose_teachers: true })),
  };
});
afterEach(() => {
  cleanup();
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});
const button = (name: string | RegExp) => screen.getByRole('button', { name });

it('las plantillas para mirar usan lo que existe y no tienen nada que responder', () => {
  const long = 'Introducción a la biología celular y molecular del ser humano';
  for (const { name, make } of [
    ...slideTemplates,
    ...coverTemplates('Animales'),
    ...coverTemplates(long),
  ]) {
    const { background, elements } = make();
    expect(backgrounds[background], name).toBeDefined();
    for (const e of elements) {
      expect(e.role).toBe('decor');
      if (e.type === 'drawing') expect(drawing(e.drawing ?? '').url, e.drawing).toBeTruthy();
      else {
        expect(inks[e.color ?? ''], e.color).toBeDefined();
        // Lo que acepta el servidor
        expect((e.text ?? '').length).toBeLessThanOrEqual(60);
      }
    }
  }
});

it('el docente arma varias láminas, y si una falla se abre esa', async () => {
  routes['POST /courses/c1/items'] = () =>
    json({ message: 'x', errors: { 'slides.0.elements': ['Está vacía.'] } }, 422);
  render(<CourseEditor id="c1" />);
  await userEvent.click(await screen.findByRole('switch', { name: 'Modo edición' }));
  await userEvent.click(button(/^Añadir actividad o recurso: /));
  await userEvent.click(button(/^Láminas/));
  await userEvent.type(screen.getByLabelText('Título'), 'Mira');

  await userEvent.click(button('Agregar una lámina'));
  expect(screen.getByText('Lámina 2 de 2')).toBeInTheDocument();
  await userEvent.click(button('Un dibujo y su nombre'));
  await userEvent.type(screen.getByLabelText(/Texto que la acompaña/), 'Es roja');
  // Nada que responder: no se elige qué hace cada cosa
  const stage = within(screen.getByRole('group', { name: 'Tu lámina' }));
  const [apple] = stage.getAllByRole('button', { name: 'Manzana' });
  if (apple) await userEvent.click(apple);
  expect(stage.getByRole('group', { name: 'Manzana' })).toBeInTheDocument();
  expect(screen.queryByLabelText('¿Qué hace?')).not.toBeInTheDocument();

  await userEvent.click(button('Mover antes'));
  await userEvent.click(button('Mover después'));
  await userEvent.click(button('Quitar la lámina'));
  expect(screen.getByText('Lámina 1 de 1')).toBeInTheDocument();
  await userEvent.click(button('Recuperarla'));
  expect(screen.getByLabelText(/Texto que la acompaña/)).toHaveValue('Es roja');

  await userEvent.click(button('Guardar en el curso'));
  expect(await screen.findByText('Está vacía.')).toBeInTheDocument();
  expect(button('Lámina 1, con un problema')).toHaveAttribute('aria-current', 'true');
  expect(sent('POST /courses/c1/items')).toMatchObject({
    type: 'SLIDES',
    slides: [
      { elements: [], text: null },
      {
        background: 'white',
        elements: [{ drawing: 'apple' }, { text: 'Manzana' }],
        text: 'Es roja',
      },
    ],
  });
});

it('la portada parte del nombre del curso, se guarda y se quita', async () => {
  routes['PUT /courses/c1/cover'] = () =>
    json(course({ cover: (sent('PUT /courses/c1/cover') as { cover: Scene | null }).cover }));
  render(<CourseEditor id="c1" />);
  await userEvent.click(await screen.findByRole('tab', { name: 'Ajustes' }));
  await userEvent.click(button('Diseñarla en el editor'));
  await userEvent.click(button('Paisaje'));
  await userEvent.click(button('Guardar imagen'));
  expect(await screen.findByRole('button', { name: 'Quitar la imagen' })).toBeInTheDocument();
  expect(sent('PUT /courses/c1/cover')).toMatchObject({ cover: { background: 'meadow' } });
  expect(JSON.stringify(sent('PUT /courses/c1/cover'))).toContain('Animales');
  // Los docentes del curso siguen ahí después de guardar
  await userEvent.click(button('Cómo se estudia'));
  expect(screen.getByRole('group', { name: 'Docentes' })).toBeInTheDocument();
  await userEvent.click(button('Lo básico'));

  await userEvent.click(button('Quitar la imagen'));
  await userEvent.click(button('Sí, quitar'));
  expect(await screen.findByText('Elegir el dibujo y el color')).toBeInTheDocument();
  expect(sent('PUT /courses/c1/cover')).toEqual({ cover: null });
});

it('el alumno pasa las láminas y ve de quién es la foto', async () => {
  routes['GET /learn/courses/c1/items/i1'] = () =>
    json({
      data: {
        id: 'i1',
        level: null,
        type: 'SLIDES',
        title: 'Mira',
        completion: 'VIEW',
        done: true,
        content: {
          slides: [
            { ...scene(), text: 'Un gato' },
            { ...scene({ image: photo, elements: [] }), text: null },
          ],
        },
      },
    });
  render(<ItemView courseId="c1" itemId="i1" />);
  expect(await screen.findByRole('img', { name: 'Gato' })).toBeInTheDocument();
  expect(screen.getByText('Un gato')).toBeInTheDocument();
  expect(button('Lámina anterior')).toBeDisabled();
  await userEvent.click(button('Lámina siguiente'));
  expect(screen.getByRole('img', { name: 'Una selva' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'fuente' })).toHaveAttribute('href', photo.source);
  expect(button('Lámina siguiente')).toBeDisabled();
});

it('a un niño se le lee lo escrito en la lámina y lo de abajo, o si no lo que se ve', () => {
  const words = { type: 'text', text: '¿Quién es?', x: 50, y: 10, size: 8, turn: 0 } as const;
  expect(spoken({ ...scene({ elements: [words, cat] }), text: 'Mira bien' })).toBe(
    '¿Quién es? Mira bien.',
  );
  expect(spoken({ ...scene(), text: null })).toBe('Gato.');
});

it('una portada no lleva enlaces dentro del suyo, y un niño no sale por la fuente de una foto', () => {
  const { container } = render(
    <>
      <Cover course={{ id: 'c1', title: 'Animales', cover: scene({ image: photo }) }} />
      <ChildContext value={true}>
        <Cover course={{ id: 'c1', title: 'Animales', cover: scene({ image: photo }) }} />
      </ChildContext>
    </>,
  );
  expect(container.querySelector('a')).toBeNull();
  expect(container).toHaveTextContent('fotos.test');
});
