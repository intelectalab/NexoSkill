import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { RichText } from '../ui/RichText';
import { CourseEditor } from './CourseEditor';
import { CourseView } from './Learn';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let routes: Record<string, () => Response>;
const calls: { key: string; body: unknown }[] = [];

const rule = {
  visible: true,
  required: true,
  completion: 'VIEW',
  opens_at: null,
  closes_at: null,
  after: null,
};
const draft = (items: unknown[] = []) => ({
  data: {
    id: 'c1',
    title: 'Matemática',
    summary: null,
    sequential: false,
    version: null,
    published_at: null,
    has_changes: true,
    sections: [{ id: 's1', title: 'Unidad 1', items }],
    teachers: [],
    can_choose_teachers: false,
  },
});

beforeEach(() => {
  Element.prototype.scrollIntoView = () => undefined;
  calls.length = 0;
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
});

afterEach(() => {
  cleanup();
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

it('el texto con formato nunca se interpreta como HTML', () => {
  const { container } = render(
    <RichText
      text={
        '# Título\n\n<script>alert(1)</script> **negrita** [aquí](https://ejemplo.test) [malo](javascript:alert(1))\n\n- uno\n- dos'
      }
    />,
  );
  expect(container.querySelector('script')).toBeNull();
  expect(screen.getByText('<script>alert(1)</script>', { exact: false })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Título' })).toBeInTheDocument();
  expect(screen.getByText('negrita').tagName).toBe('STRONG');
  expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
    'https://ejemplo.test',
  ]);
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
});

it('el docente agrega un enlace a un curso oculto, y nada le pide publicar', async () => {
  routes = {
    'GET /courses/c1': () => json(draft()),
    'POST /courses/c1/items': () =>
      json(
        draft([
          {
            id: 'i1',
            section_id: 's1',
            type: 'LINK',
            title: 'Video',
            text: null,
            url: 'https://a.test',
            file: null,
            files: [],
            pages: [],
            rule,
          },
        ]),
        201,
      ),
  };
  render(<CourseEditor id="c1" />);
  expect(await screen.findByText('Oculto para los alumnos')).toBeInTheDocument();
  expect(screen.getByRole('switch', { name: 'Visible para los alumnos' })).not.toBeChecked();
  expect(screen.queryByText(/sin publicar/i)).toBeNull();
  // Sin el modo edición solo se lee y se comparte
  expect(screen.queryByRole('button', { name: /^Añadir/ })).toBeNull();

  await userEvent.click(screen.getByRole('switch', { name: 'Modo edición' }));
  await userEvent.click(screen.getByRole('button', { name: /^Añadir actividad o recurso: / }));
  await userEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: /^Enlace/ }),
  );
  // Ya no es una ventana: ocupa el lugar del curso
  expect(screen.queryByRole('dialog')).toBeNull();
  await userEvent.type(screen.getByLabelText('Título'), 'Video');
  await userEvent.type(screen.getByLabelText('Dirección'), 'https://a.test');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar en el curso' }));

  expect(await screen.findByRole('button', { name: 'Editar: Video' })).toBeInTheDocument();
  expect(calls.find((c) => c.key === 'POST /courses/c1/items')?.body).toMatchObject({
    type: 'LINK',
    title: 'Video',
    url: 'https://a.test',
    section_id: 's1',
  });
});

it('lo que quedó a medias se dice, y se puede revisar otra vez', async () => {
  const why = '«Parcial» todavía no tiene preguntas: agrégalas u ocúltalo.';
  const shown = (publish_problem: string | null) => ({
    data: { ...draft().data, version: 2, has_changes: false, publish_problem },
  });
  let now: string | null = why;
  routes = {
    'GET /courses/c1': () => json(shown(now)),
    'POST /courses/c1/publish': () => {
      now = null;
      return json({ data: { version: 3, problem: null } });
    },
  };
  render(<CourseEditor id="c1" />);
  expect(await screen.findByText(new RegExp(why))).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Revisar otra vez' }));
  expect(await screen.findByText('Listo. Tus alumnos ya lo ven.')).toBeInTheDocument();
  expect(screen.queryByText(new RegExp(why))).toBeNull();
});

it('el alumno ve por qué un elemento está cerrado, y no puede abrirlo', async () => {
  routes = {
    'GET /learn/courses/c1': () =>
      json({
        data: {
          id: 'c1',
          title: 'Matemática',
          summary: null,
          progress: 50,
          sections: [
            {
              id: 's1',
              title: 'Unidad 1',
              items: [
                {
                  id: 'a',
                  type: 'LABEL',
                  title: 'Hola',
                  required: false,
                  completion: 'VIEW',
                  done: false,
                  lock: null,
                  text: 'Bienvenidos',
                },
                {
                  id: 'b',
                  type: 'TEXT',
                  title: 'Lectura',
                  required: true,
                  completion: 'VIEW',
                  done: true,
                  lock: null,
                  text: null,
                },
                {
                  id: 'c',
                  type: 'BOOK',
                  title: 'Libro',
                  required: true,
                  completion: 'VIEW',
                  done: false,
                  lock: { reason: 'AFTER', item: 'Lectura' },
                  text: null,
                },
              ],
            },
          ],
        },
      }),
  };
  render(<CourseView id="c1" />);

  expect(await screen.findByText('Bienvenidos')).toBeInTheDocument();
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
  expect(screen.getByRole('link', { name: /Lectura/ })).toHaveAttribute('href', '/cursos/c1/b');
  expect(screen.getByText('Primero termina «Lectura»')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /Libro/ })).not.toBeInTheDocument();
});
