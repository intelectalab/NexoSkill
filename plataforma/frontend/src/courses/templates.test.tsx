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
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

it('sin patrones, «Empezar desde» busca entre todos: dice cuántos hay y se elige con el teclado', async () => {
  routes['POST /courses/k399/copy'] = () => json({ data: { id: 'n1' } }, 201);
  render(<NewCourse id={null} />);
  await userEvent.type(screen.getByLabelText('Nombre del curso'), 'Nuevo');
  const field = await screen.findByRole('combobox', { name: 'Empezar desde' });
  expect(await screen.findByText('412 cursos en total')).toBeVisible();
  expect(screen.queryByRole('listbox')).toBeNull();

  await userEvent.type(field, 'c-399');
  expect(await screen.findByText('1 curso encontrado')).toBeInTheDocument();
  expect(screen.getByRole('option', { name: /Curso 399.*C-399/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await userEvent.keyboard('{Enter}');
  // Enter elige: no crea el curso
  expect(sent('POST /courses/k399/copy')).toHaveLength(0);
  expect(screen.getByRole('group', { name: 'Empezar desde' })).toHaveTextContent('Curso 399');
  expect(screen.getByRole('button', { name: 'Cambiar' })).toHaveFocus();
  await userEvent.click(screen.getByRole('button', { name: 'Crear curso' }));
  await waitFor(() => expect(sent('POST /courses/k399/copy')).toHaveLength(1));
});

it('con patrones se listan solo ellos, y debajo se puede buscar entre todos', async () => {
  rows = [...many, card('p', 'Matemática base', { short_name: 'MAT-0', is_template: true })];
  render(<NewCourse id={null} />);
  const pick = await screen.findByLabelText('Empezar desde');
  expect(
    within(pick)
      .getAllByRole('option')
      .map((o) => o.textContent),
  ).toEqual(['Un curso en blanco', 'Matemática base · MAT-0']);
  await userEvent.selectOptions(pick, 'p');
  expect(screen.getByText(/^Se copia todo lo armado/)).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Buscar entre todos los cursos' }));
  expect(screen.queryByText(/^Se copia todo lo armado/)).toBeNull();
  expect(
    await screen.findByText('Se muestran 30 de 413 cursos. Escribe para encontrar el tuyo.'),
  ).toBeVisible();
  await userEvent.type(screen.getByRole('combobox', { name: 'Empezar desde' }), 'curso 400');
  await userEvent.click(await screen.findByRole('option', { name: /Curso 400/ }));
  expect(screen.getByText(/^Se copia todo lo armado/)).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Ver solo los cursos patrón' }));
  expect(screen.getByLabelText('Empezar desde')).toHaveValue('');
});

it('sin ningún curso todavía, no se ofrece empezar desde otro', async () => {
  rows = [];
  render(<NewCourse id={null} />);
  await waitFor(() => expect(sent('GET /courses')).toHaveLength(2));
  await waitFor(() => expect(screen.queryByLabelText('Empezar desde')).toBeNull());
});

it('la lista de cursos marca los patrones, los filtra y dice si no caben todos', async () => {
  rows = [card('p', 'Matemática base', { is_template: true }), ...many];
  routes['PUT /courses/k0'] = () => json({ data: saved });
  render(<CourseList admin />);
  expect(await screen.findByText(/^Se muestran 200 de 413 cursos/)).toBeVisible();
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

it('«Guardado» se nota y termina en «Todo guardado»; un fallo dice por qué y deja reintentar', async () => {
  render(<Settings />);
  const said = () => screen.getAllByRole('status')[0];
  expect(said()).toHaveTextContent('Se guarda solo.');
  await userEvent.selectOptions(screen.getByLabelText('Nivel'), 'BASIC');
  await waitFor(() => expect(said()).toHaveTextContent(/^Guardado$/), { timeout: 2000 });
  expect(said()).not.toHaveClass('text-muted');
  expect(said()?.querySelector('svg')).not.toBeNull();
  await waitFor(() => expect(said()).toHaveTextContent(/^Todo guardado$/), { timeout: 6000 });

  const works = routes['PUT /courses/c1'];
  routes['PUT /courses/c1'] = () => json({ message: 'Sin conexión por ahora.' }, 503);
  await userEvent.selectOptions(screen.getByLabelText('Nivel'), 'MIDDLE');
  await waitFor(() => expect(said()).toHaveTextContent('No se guardó: '), { timeout: 2000 });
  if (works) routes['PUT /courses/c1'] = works;
  await userEvent.click(screen.getByRole('button', { name: 'Volver a intentar' }));
  await waitFor(() => expect(said()).toHaveTextContent(/^Guardado$/));
  expect(saved.difficulty).toBe('MIDDLE');

  // Un dato que no se aceptó no está guardado, aunque ya no haya nada en camino
  routes['PUT /courses/c1'] = () =>
    json({ message: 'x', errors: { short_name: ['Otro curso ya usa ese nombre corto.'] } }, 422);
  await userEvent.type(screen.getByLabelText('Nombre corto (opcional)'), 'M');
  await waitFor(() => expect(said()).toHaveTextContent(/^Corrige lo marcado en rojo/), {
    timeout: 2000,
  });
}, 20_000);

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
