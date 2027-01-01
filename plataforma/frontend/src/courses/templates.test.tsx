import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Evaluations } from '../grades/Evaluations';
import { PLAIN, TemplateContext } from '../template';
import type { Draft } from './api';
import { CourseEditor } from './CourseEditor';
import { CourseList } from './CourseList';
import { NewCourse } from './setup/NewCourse';
import { Setup } from './setup/Setup';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const calls: { key: string; query: URLSearchParams; body: unknown }[] = [];
const sent = (key: string) => calls.filter((c) => c.key === key);
let routes: Record<string, (body: unknown) => Response>;

/** La institución tiene 412 cursos: el servidor busca y dice cuántos hay. */
const card = (id: string, title: string, over: object = {}) => ({
  id,
  title,
  short_name: null,
  summary: null,
  students: 0,
  published: true,
  has_changes: false,
  state: 'ACTIVE',
  ...over,
});
const many = Array.from({ length: 412 }, (_, i) =>
  card(`k${String(i)}`, `Curso ${String(i)}`, { short_name: `C-${String(i)}` }),
);
let rows = many;
let saved: Record<string, unknown>;

const page = (id: string, title: string) => ({
  id,
  section_id: 'x',
  type: 'TEXT',
  title,
  text: 'x',
  url: null,
  file: null,
  files: [],
  pages: [],
  questions: [],
  rule: {
    visible: true,
    required: false,
    completion: 'VIEW',
    opens_at: null,
    closes_at: null,
    after: null,
  },
});

function Settings() {
  const [course, setCourse] = useState(() => saved as unknown as Draft);
  return <Setup course={course} onSaved={(next) => setCourse({ ...course, ...next })} />;
}

beforeEach(() => {
  Element.prototype.scrollIntoView = () => undefined;
  calls.length = 0;
  rows = many;
  saved = {
    id: 'c1',
    title: 'Costura',
    short_name: 'COS',
    summary: null,
    sequential: false,
    level: null,
    version: 1,
    published_at: null,
    has_changes: false,
    mode: 'GUIDED',
    after_end: 'DAYS',
    after_days: 90,
    teachers: [],
    can_choose_teachers: false,
    sections: [{ id: 's1', title: 'Módulo 1', items: [] }],
  };
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  routes = {
    'PUT /courses/c1': (body) => {
      saved = { ...saved, ...(body as object) };
      return json({ data: saved });
    },
    'GET /mocks/manage': () => json({ data: { mocks: [], topics: [], questions: [] } }),
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const [path = '', search = ''] = url.replace('/api/v1', '').split('?');
    const key = `${init.method ?? 'GET'} ${path}`;
    const query = new URLSearchParams(search);
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    calls.push({ key, query, body });
    if (key === 'GET /courses') {
      const found = rows.filter(
        (c) =>
          (!query.has('templates') || 'is_template' in c) &&
          `${c.title} ${String(c.short_name)}`
            .toLowerCase()
            .includes((query.get('q') ?? '').toLowerCase()),
      );
      return Promise.resolve(
        json({
          data: found.slice(0, Number(query.get('limit') ?? 200)),
          total: found.length,
          categories: [],
        }),
      );
    }
    const route = routes[key];
    return route
      ? Promise.resolve(route(body))
      : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

const templates = () => screen.getByRole('combobox', { name: 'Seleccione plantilla' });

it('la plantilla se busca dentro del campo por nombre o código, y se elige con el teclado', async () => {
  routes['POST /courses/k399/copy'] = () => json({ data: { id: 'n1' } }, 201);
  render(<NewCourse id={null} />);
  await userEvent.type(screen.getByLabelText('Nombre del curso'), 'Nuevo');
  expect(templates()).toHaveValue('Ninguna · empezar en blanco');
  // Qué se copia y qué no, sin abrir la lista
  expect(screen.getByText(/^Se copia todo lo armado.*No se copian alumnos/)).toBeVisible();
  expect(screen.queryByRole('listbox')).toBeNull();

  await userEvent.click(templates());
  expect(
    await screen.findByText(/^Se muestran 30 de 412 cursos\. Escribe el nombre o el código/),
  ).toBeVisible();
  await userEvent.type(templates(), 'c-399');
  expect(await screen.findByRole('option', { name: 'Curso 399 · C-399' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1));
  await userEvent.keyboard('{Enter}');
  // Enter elige: no crea el curso
  expect(sent('POST /courses/k399/copy')).toHaveLength(0);
  expect(templates()).toHaveValue('Curso 399 · C-399');
  await userEvent.click(screen.getByRole('button', { name: 'Crear curso' }));
  await waitFor(() => expect(sent('POST /courses/k399/copy')).toHaveLength(1));
});

it('los cursos patrón van primero, cada uno con su categoría, y se puede volver a «Ninguna»', async () => {
  rows = [
    card('p', 'Geometría', { short_name: 'GEO234', category: 'Ciencias', is_template: true }),
    ...many.slice(0, 2),
  ];
  render(<NewCourse id={null} />);
  await userEvent.click(templates());
  await screen.findByRole('option', { name: 'Geometría · GEO234 · Ciencias' });
  expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
    'Ninguna · empezar en blanco',
    'Geometría · GEO234 · Ciencias',
    'Curso 0 · C-0',
    'Curso 1 · C-1',
  ]);
  expect(screen.getByText('Plantillas')).toBeVisible();
  expect(screen.getByText('Otros cursos')).toBeVisible();
  expect(sent('GET /courses').at(-1)?.query.get('templates_first')).toBe('1');
  await userEvent.keyboard('{ArrowDown}{Enter}');
  expect(templates()).toHaveValue('Geometría · GEO234');
  expect(screen.queryByLabelText('Categoría')).toBeNull();

  await userEvent.click(templates());
  await userEvent.click(screen.getByRole('option', { name: 'Ninguna · empezar en blanco' }));
  expect(templates()).toHaveValue('Ninguna · empezar en blanco');
  await userEvent.type(templates(), 'nada así');
  expect(await screen.findByText(/^Ningún curso coincide/)).toBeVisible();
  await userEvent.keyboard('{Escape}');
  expect(templates()).toHaveValue('Ninguna · empezar en blanco');
});

it('la lista de cursos marca los patrones, los filtra y se pasa de página', async () => {
  rows = [card('p', 'Matemática base', { is_template: true }), ...many];
  routes['PUT /courses/k0'] = () => json({ data: saved });
  render(<CourseList admin />);
  expect(await screen.findByText('413 cursos')).toBeVisible();
  expect(screen.getByText('Página 1 de 18')).toBeVisible();
  expect(sent('GET /courses').at(-1)?.query.get('state')).toBe('OPEN');
  expect(screen.getAllByText('Patrón')).toHaveLength(1);
  await userEvent.click(screen.getByRole('button', { name: 'Acciones de Curso 0' }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Convertir en patrón' }));
  await waitFor(() => expect(sent('PUT /courses/k0')[0]?.body).toEqual({ is_template: true }));

  await userEvent.selectOptions(screen.getByLabelText('Estado'), 'Cursos patrón');
  await waitFor(() => expect(screen.queryByText('Curso 0')).toBeNull());
  expect(screen.getByText('Matemática base')).toBeVisible();
  await waitFor(() => expect(sent('GET /courses').at(-1)?.query.get('templates')).toBe('1'));
}, 20_000);

it('en Ajustes se marca como patrón y se trae contenido, cada módulo a donde se indica', async () => {
  rows = [card('c2', 'Biología', { short_name: 'BIO' })];
  routes['GET /courses/c2'] = () =>
    json({
      data: {
        ...saved,
        id: 'c2',
        sections: [
          { id: 'x1', title: 'Módulo 1', items: [page('a', 'Núcleo')] },
          { id: 'x2', title: 'Plantas', items: [page('b', 'Hojas'), page('c', 'Flores')] },
        ],
      },
    });
  routes['POST /courses/c1/bring'] = () => json({ data: saved }, 201);
  render(<Settings />);
  await userEvent.click(screen.getByRole('switch', { name: 'Es un curso patrón' }));
  await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await waitFor(() => expect(sent('PUT /courses/c1')[0]?.body).toEqual({ is_template: true }), {
    timeout: 2000,
  });

  await userEvent.click(screen.getByRole('button', { name: 'Traer contenido de otro curso' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Traer contenido de otro curso' }));
  await userEvent.click(await dialog.findByRole('option', { name: /Biología/ }));
  expect(sent('GET /courses').at(-1)?.query.get('except')).toBe('c1');
  // Se marcan al revés: llegan en el orden de aquel curso
  await userEvent.click(await dialog.findByRole('checkbox', { name: 'Todo: Plantas' }));
  await userEvent.click(dialog.getByRole('checkbox', { name: 'Todo: Módulo 1' }));
  expect(dialog.getByLabelText('«Módulo 1» va a')).toHaveValue('s1');
  expect(dialog.getByLabelText('«Plantas» va a')).toHaveDisplayValue('Un módulo nuevo: «Plantas»');
  await userEvent.click(dialog.getByRole('button', { name: 'Traer 3 elementos' }));
  await waitFor(() =>
    expect(sent('POST /courses/c1/bring')[0]?.body).toEqual({
      from: 'c2',
      places: [
        { section_id: 's1', title: 'Módulo 1', items: ['a'] },
        { section_id: null, title: 'Plantas', items: ['b', 'c'] },
      ],
    }),
  );
  expect(await screen.findByText('Listo. Lo que trajiste está en «Contenido».')).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('los tres modos se ofrecen siempre; con los simulacros apagados en la institución, lo avisa', async () => {
  render(<Settings />);
  await userEvent.click(screen.getByRole('button', { name: 'Cómo se estudia' }));
  for (const name of [/^Con docente/, /^A su ritmo/, /^Solo simulacros/])
    expect(screen.getByRole('button', { name })).toBeVisible();
  cleanup();

  render(
    <TemplateContext value={{ ...PLAIN, off: ['mocks'] }}>
      <Settings />
    </TemplateContext>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Cómo se estudia' }));
  await userEvent.click(screen.getByRole('button', { name: /^Solo simulacros/ }));
  expect(screen.getByText(/^Los simulacros están apagados en tu institución/)).toBeVisible();
});

it('con la pestaña «Simulacros» apagada, el aviso la enciende ahí mismo', async () => {
  history.replaceState(null, '', '/cursos/c1/evaluaciones/simulacros');
  function Page() {
    const [course, setCourse] = useState({ ...saved, has_mocks: false } as unknown as Draft);
    return (
      <Evaluations
        course={course}
        onChange={(next) => setCourse({ ...course, ...next })}
        onCreate={null}
        onEdit={() => undefined}
      />
    );
  }
  render(<Page />);
  expect(screen.getByText(/^La pestaña «Simulacros» está apagada/)).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Encender «Simulacros»' }));
  expect(await screen.findByText(/^La pestaña «Simulacros» ya está encendida/)).toBeVisible();
  expect(sent('PUT /courses/c1')[0]?.body).toEqual({ has_mocks: true });
  expect(screen.queryByRole('button', { name: 'Encender «Simulacros»' })).toBeNull();
});

it('en el banco del curso, lo mismo con «Practicar»', async () => {
  saved = { ...saved, has_practice: false };
  routes['GET /courses/c1'] = () => json({ data: saved });
  render(<CourseEditor id="c1" />);
  await userEvent.click(await screen.findByRole('button', { name: /Más/ }));
  await userEvent.click(await screen.findByRole('menuitem', { name: /Banco/ }));
  await userEvent.click(await screen.findByRole('button', { name: 'Encender «Practicar»' }));
  await waitFor(() => expect(sent('PUT /courses/c1')[0]?.body).toEqual({ has_practice: true }));
});
