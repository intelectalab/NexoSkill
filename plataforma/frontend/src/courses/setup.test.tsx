import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { areaOf, fitsWide } from '../questions/crop';
import { Office } from '../permissions';
import { PLAIN, TemplateContext } from '../template';
import { CourseList } from './CourseList';
import { MyCourses } from './Learn';
import type { Draft } from './api';
import { codeOf } from './setup/code';
import { NewCourse } from './setup/NewCourse';
import { Setup } from './setup/Setup';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let routes: Record<string, (body: unknown, query: URLSearchParams) => Response>;
const calls: { key: string; body: unknown }[] = [];
const sent = (key: string) => calls.filter((c) => c.key === key).map((c) => c.body);

let saved: Record<string, unknown>;
const card = (over: object) => ({
  id: 'a',
  title: 'Costura',
  summary: null,
  category: 'Moda',
  students: 24,
  sections: 5,
  items: 9,
  teachers: ['Rosa Quiroz'],
  published: true,
  has_changes: false,
  state: 'ACTIVE',
  archived: false,
  progress: 62,
  starts_on: null,
  ...over,
});

const save = () => userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

const pickCategory = async (name: string) => {
  await userEvent.click(await screen.findByRole('combobox', { name: 'Categoría' }));
  await userEvent.click(await screen.findByRole('option', { name: new RegExp(`^${name}`) }));
};

/** Los «Ajustes» del curso guardado. */
function Settings() {
  const [course, setCourse] = useState(
    () => ({ ...saved, teachers: [], can_choose_teachers: false }) as unknown as Draft,
  );
  return <Setup course={course} onSaved={(next) => setCourse({ ...course, ...next })} />;
}

beforeEach(() => {
  Element.prototype.scrollIntoView = () => undefined;
  calls.length = 0;
  saved = {
    id: 'c1',
    title: 'Costura',
    short_name: 'COS',
    summary: null,
    sequential: false,
    level: null,
    version: null,
    published_at: null,
    has_changes: true,
    mode: 'GUIDED',
    after_end: 'DAYS',
    after_days: 90,
    sections: [{ id: 's1', title: 'Unidad 1', items: [] }],
  };
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  routes = {
    'GET /courses': () => json({ data: [], categories: ['Moda'] }),
    'GET /courses/c1': () => json({ data: { ...saved, teachers: [], can_choose_teachers: false } }),
    'PUT /courses/c1': (body) => {
      saved = { ...saved, ...(body as object) };
      return json({ data: saved });
    },
    'GET /course-code': () => json({ data: { taken: false, free: null } }),
    'GET /schedule': () => json({ data: [] }),
    'GET /course-categories': () =>
      json({ data: [{ id: 'k1', name: 'Moda', drawing: null, courses: 2 }] }),
    'POST /course-categories': (body) =>
      json({
        data: [{ id: 'k2', name: (body as { name: string }).name, drawing: null, courses: 0 }],
        name: (body as { name: string }).name,
      }),
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').split('?')[0] ?? ''}`;
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    calls.push({ key, body });
    const route = routes[key];
    return route
      ? Promise.resolve(route(body, new URLSearchParams(url.split('?')[1])))
      : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

it('la tarjeta entera es el enlace, y sus acciones van aparte en un menú con teclado', async () => {
  const rows = [
    card({}),
    card({ id: 'b', title: 'Bordado', category: 'Arte', state: 'DRAFT', published: false }),
    card({ id: 'z', title: 'Tejido', state: 'OVER', archived: true }),
  ];
  // Quien filtra es el servidor
  routes['GET /courses'] = (_body, query) => {
    const [state, category] = [query.get('state'), query.get('category')];
    const data = rows.filter(
      (c) => (c.state === 'OVER') === (state === 'OVER') && (!category || c.category === category),
    );
    return json({ data, total: data.length, any: true, categories: ['Arte', 'Moda'] });
  };
  routes['PUT /courses/a/archived'] = () => new Response(null, { status: 204 });
  render(<CourseList admin={false} />);
  expect(await screen.findByRole('link', { name: 'Costura' })).toHaveAttribute('href', '/cursos/a');
  expect(screen.getAllByText('5 módulos · 24 alumnos')[0]).toBeInTheDocument();
  expect(screen.getAllByRole('progressbar', { name: 'avance del grupo' })[0]).toHaveAttribute(
    'aria-valuenow',
    '62',
  );
  expect(screen.queryByText('Tejido')).toBeNull();

  await userEvent.selectOptions(screen.getByLabelText('Estado'), 'OVER');
  expect(await screen.findByRole('link', { name: 'Tejido' })).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Estado'), '');
  await userEvent.selectOptions(screen.getByLabelText('Categoría'), 'Moda');
  await waitFor(() => expect(screen.queryByText('Bordado')).toBeNull());

  const button = await screen.findByRole('button', { name: 'Acciones de Costura' });
  button.focus();
  await userEvent.keyboard('{Enter}');
  expect(screen.getByRole('menuitem', { name: 'Editar' })).toHaveFocus();
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('menu')).toBeNull();
  expect(button).toHaveFocus();
  await userEvent.keyboard('{Enter}{ArrowUp}{ArrowUp}{Enter}');
  await userEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Sí, archivar' }),
  );
  await waitFor(() => expect(sent('PUT /courses/a/archived')).toEqual([{ archived: true }]));

  // Eliminar para siempre: si no se puede, dice por qué y sigue ahí
  const why = 'Este curso tiene ventas registradas. Archívalo para que no aparezca más.';
  routes['DELETE /courses/a'] = () => json({ message: why, errors: { course: [why] } }, 422);
  await userEvent.click(screen.getByRole('button', { name: 'Acciones de Costura' }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Eliminar' }));
  await userEvent.click(screen.getByRole('button', { name: 'Sí, eliminar para siempre' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(why);
});

it('duplicar pide el nombre y, si el original tenía fecha, la nueva', async () => {
  routes['GET /courses'] = () =>
    json({ data: [card({ starts_on: '2027-01-12' })], categories: [] });
  routes['POST /courses/a/copy'] = () => json({ data: { id: 'n1' } }, 201);
  render(<CourseList admin />);
  await userEvent.click(await screen.findByRole('button', { name: 'Acciones de Costura' }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Duplicar' }));
  await userEvent.type(screen.getByLabelText(/Empieza/), '2027-05-01');
  await userEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Duplicar' }),
  );
  await waitFor(() => expect(location.pathname).toBe('/cursos/n1'));
  expect(sent('POST /courses/a/copy')).toEqual([
    { title: 'Costura (copia)', starts_on: '2027-05-01', short_name: 'COS-COP' },
  ]);
});

it('con solo el nombre ya hay curso, y se abre para ponerle contenido', async () => {
  routes['POST /courses'] = () => json({ data: saved }, 201);
  render(<NewCourse id={null} />);
  await userEvent.type(screen.getByLabelText('Nombre del curso'), 'Costura{Enter}');
  await waitFor(() => expect(location.pathname).toBe('/cursos/c1'));
  expect(sent('POST /courses')).toEqual([
    { title: 'Costura', short_name: 'COS', category: null, visible: true },
  ]);
  expect(history.state).toEqual({ open: 'edit' });
});

it('el código se propone con el nombre, se corrige encima y dice al escribirlo si ya existe', async () => {
  const taken = ['MAT-3A', 'BMA 03'];
  const asked: string[] = [];
  const real = fetch;
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const code = new URLSearchParams(url.split('?')[1]).get('code');
    if (!url.includes('/course-code') || code === null) return real(url, init);
    asked.push(code);
    const free = taken.includes(code) ? `${code}-2` : null;
    return Promise.resolve(json({ data: { taken: free !== null, free } }));
  });
  routes['POST /courses'] = () => json({ data: saved }, 201);
  render(<NewCourse id={null} />);
  const code = () => screen.getByRole('textbox', { name: 'Código del curso' });
  expect(screen.getByRole('button', { name: 'Crear curso' })).toBeDisabled();
  await userEvent.type(screen.getByLabelText('Nombre del curso'), 'Matemática 3');
  expect(code()).toHaveValue('MAT-3');
  await userEvent.type(screen.getByLabelText('Nombre del curso'), 'A');
  // Ya lo tiene otro: el propuesto cambia solo
  await waitFor(() => expect(code()).toHaveValue('MAT-3A-2'));

  await userEvent.clear(code());
  expect(screen.getByRole('button', { name: 'Crear curso' })).toBeDisabled();
  expect(screen.getByText('Falta el código del curso.')).toBeVisible();
  await userEvent.type(code(), 'BMA 03');
  expect(await screen.findByText('Otro curso ya usa este código.')).toBeVisible();
  expect(sent('POST /courses')).toEqual([]);
  await userEvent.click(screen.getByRole('button', { name: 'Usar BMA 03-2' }));
  // Lo escrito a mano ya no lo cambia el nombre
  await userEvent.type(screen.getByLabelText('Nombre del curso'), ' tarde');
  expect(code()).toHaveValue('BMA 03-2');
  const visible = screen.getByRole('switch', { name: 'Visible para los alumnos' });
  expect(visible).toBeChecked();
  await userEvent.click(visible);
  await userEvent.click(screen.getByRole('button', { name: 'Crear curso' }));
  await waitFor(() =>
    expect(sent('POST /courses')).toEqual([
      { title: 'Matemática 3A tarde', short_name: 'BMA 03-2', category: null, visible: false },
    ]),
  );
});

it('el código sale de las palabras que dicen algo y de los números', () => {
  for (const [title, code] of [
    ['Matemática 3A', 'MAT-3A'],
    ['Matemática 3.º A', 'MAT-3A'],
    ['Historia del Perú', 'HIS-PER'],
    ['Física II', 'FIS-II'],
    ['Excel básico para contadores 2027', 'EXC-BAS-2027'],
    ['«¿?»', ''],
  ] as const)
    expect(codeOf(title)).toBe(code);
});

it('un curso de antes trae el código propuesto; se confirma, o va con lo demás que se guarde', async () => {
  saved = { ...saved, short_name: null };
  render(<Settings />);
  expect(screen.getByLabelText('Código del curso')).toHaveValue('COS');
  expect(screen.getByText(/^Este curso todavía no tiene código/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: 'Usar este código' }));
  await save();
  await waitFor(() => expect(sent('PUT /courses/c1')).toEqual([{ short_name: 'COS' }]));
  expect(screen.queryByRole('button', { name: 'Usar este código' })).toBeNull();
  cleanup();

  calls.length = 0;
  saved = { ...saved, short_name: null };
  render(<Settings />);
  await userEvent.selectOptions(screen.getByLabelText('Nivel'), 'BASIC');
  await save();
  await waitFor(() =>
    expect(sent('PUT /courses/c1')).toEqual([{ short_name: 'COS', difficulty: 'BASIC' }]),
  );
});

it('la copia de otro curso nace oculta si no se dice otra cosa', async () => {
  routes['GET /courses'] = () => json({ data: [card({})], categories: ['Moda'] });
  routes['POST /courses/a/copy'] = () => json({ data: { ...saved, id: 'n1' } }, 201);
  render(<NewCourse id={null} />);
  await userEvent.type(screen.getByLabelText('Nombre del curso'), 'Costura 2');
  await userEvent.click(screen.getByRole('combobox', { name: 'Seleccione plantilla' }));
  await userEvent.click(await screen.findByRole('option', { name: 'Costura · Moda' }));
  expect(screen.getByRole('switch', { name: 'Visible para los alumnos' })).not.toBeChecked();
  await userEvent.click(screen.getByRole('button', { name: 'Crear curso' }));
  await waitFor(() =>
    expect(sent('POST /courses/a/copy')).toEqual([
      { title: 'Costura 2', starts_on: null, short_name: 'COS-2', visible: false },
    ]),
  );
});

it('la categoría se elige de la lista o se escribe ahí mismo', async () => {
  routes['POST /courses'] = () => json({ data: saved }, 201);
  render(<NewCourse id={null} />);
  await pickCategory('Crear categoría');
  expect(screen.getByLabelText('Nueva categoría')).toHaveFocus();
  await userEvent.type(screen.getByLabelText('Nueva categoría'), 'Arte');
  await userEvent.type(screen.getByLabelText('Nombre del curso'), 'Bordado');
  await userEvent.click(screen.getByRole('button', { name: 'Crear curso' }));
  await waitFor(() =>
    expect(sent('POST /courses')).toMatchObject([{ title: 'Bordado', category: 'Arte' }]),
  );
});

it('sin categorías todavía, la primera se escribe directamente', async () => {
  routes['GET /courses'] = () => json({ data: [], categories: [] });
  routes['GET /course-categories'] = () => json({ data: [] });
  routes['POST /courses'] = () => json({ data: saved }, 201);
  render(<NewCourse id={null} />);
  await userEvent.type(await screen.findByLabelText('Categoría (opcional)'), 'Arte');
  await userEvent.type(screen.getByLabelText('Nombre del curso'), 'Bordado{Enter}');
  await waitFor(() =>
    expect(sent('POST /courses')).toMatchObject([{ title: 'Bordado', category: 'Arte' }]),
  );
});

it('la dirección de los pasos de antes lleva a los ajustes', () => {
  render(<NewCourse id="c1" />);
  expect(location.pathname).toBe('/cursos/c1/ajustes');
});

it('en los ajustes, una categoría nueva se guarda con el botón', async () => {
  render(<Settings />);
  await pickCategory('Crear categoría');
  await userEvent.type(screen.getByLabelText('Nueva categoría'), 'Arte{Enter}');
  await waitFor(() =>
    expect(screen.getByRole('combobox', { name: 'Categoría' })).toHaveValue('Arte'),
  );
  expect(sent('PUT /courses/c1')).toEqual([]);
  await save();
  await waitFor(() => expect(sent('PUT /courses/c1')).toEqual([{ category: 'Arte' }]));
});

it('cada parte dice lo que tiene puesto, y se abren varias a la vez', async () => {
  render(<Settings />);
  const dates = screen.getByRole('button', { name: 'Fechas' });
  expect(dates).toHaveAttribute('aria-expanded', 'false');
  expect(dates).toHaveAccessibleDescription('Sin fechas');
  await userEvent.click(dates);
  await userEvent.type(await screen.findByLabelText('Empieza'), '2027-01-12');
  expect(dates).toHaveAccessibleDescription('Desde el 12 de enero de 2027');
  expect(screen.getByLabelText('Nombre del curso')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Abrir todo' }));
  expect(screen.getByRole('button', { name: 'Quién entra' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Cerrar todo' }));
  expect(dates).toHaveAttribute('aria-expanded', 'false');
});

it('guarda junto lo que se escribió y se abre cualquier parte en cualquier orden', async () => {
  render(<Settings />);
  await pickCategory('Moda');
  await userEvent.selectOptions(screen.getByLabelText('Nivel'), 'BASIC');
  await userEvent.click(screen.getByRole('button', { name: 'Fechas' }));
  expect(sent('PUT /courses/c1')).toEqual([]);
  await save();
  await waitFor(() =>
    expect(sent('PUT /courses/c1')).toEqual([{ category: 'Moda', difficulty: 'BASIC' }]),
  );
  await userEvent.click(screen.getByLabelText(/^Sin fecha de fin/));
  expect(screen.queryByLabelText('Termina')).toBeNull();
  await save();
  await waitFor(() => expect(sent('PUT /courses/c1')).toHaveLength(2));
  expect(sent('PUT /courses/c1')[1]).toEqual({ access_days: 90 });
  expect(await screen.findByText('Guardado')).toBeInTheDocument();
});

it('un dato mal escrito no detiene a los demás', async () => {
  routes['PUT /courses/c1'] = (body) =>
    'enroll_key' in (body as object)
      ? json(
          { message: 'x', errors: { enroll_key: ['Otro curso ya usa esa clave. Elige otra.'] } },
          422,
        )
      : json({ data: { ...saved, ...(body as object) } });
  render(<Settings />);
  await userEvent.click(await screen.findByRole('button', { name: 'Quién entra' }));
  await userEvent.click(screen.getByLabelText('Con una clave de matrícula'));
  await userEvent.type(screen.getByLabelText('Clave'), 'hilo');
  await userEvent.type(screen.getByLabelText('Cupos (opcional)'), '20');
  await save();
  expect(
    await screen.findByText('Otro curso ya usa esa clave. Elige otra.', {}, { timeout: 2000 }),
  ).toBeInTheDocument();
  await waitFor(() => expect(sent('PUT /courses/c1')).toContainEqual({ seats: 20 }));
});

it('escribir el número de módulos no quita ninguno a medio escribir', async () => {
  render(<Settings />);
  await userEvent.click(await screen.findByRole('button', { name: 'Cómo se estudia' }));
  const field = screen.getByLabelText('Módulos');
  await userEvent.clear(field);
  await userEvent.type(field, '12');
  expect(sent('PUT /courses/c1')).toEqual([]);
  await save();
  await waitFor(() => expect(sent('PUT /courses/c1')).toEqual([{ modules: 12 }]), {
    timeout: 2000,
  });
});

it('dice qué falta sin abrirlo, y no impide mostrar el curso', async () => {
  routes['PUT /courses/c1/visible'] = (body) => {
    saved = { ...saved, version: (body as { visible: boolean }).visible ? 1 : null };
    return json({ data: saved });
  };
  render(<Settings />);
  expect(
    await screen.findByText(
      'Faltan 5 cosas: imagen, presentación, fecha de inicio, contenido de «Unidad 1», docente',
    ),
  ).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Publicar · faltan 5' }));
  expect(screen.getByText('«Unidad 1» no tiene contenido')).toBeInTheDocument();
  expect(screen.getByText('La fecha de inicio')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Publicar así' })).toBeEnabled();

  const visible = screen.getByRole('switch', { name: 'Visible para los alumnos' });
  expect(visible).not.toBeChecked();
  await userEvent.click(visible);
  expect(visible).toBeChecked();
  // Volver a dejarlo como estaba apaga el botón
  await userEvent.click(visible);
  expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
  await userEvent.click(visible);
  expect(sent('PUT /courses/c1/visible')).toEqual([]);
  await save();
  await waitFor(() => expect(sent('PUT /courses/c1/visible')).toHaveLength(1));
  await userEvent.click(visible);
  await save();
  await waitFor(() => expect(visible).not.toBeChecked());
  expect(sent('PUT /courses/c1/visible')).toEqual([{ visible: true }, { visible: false }]);
  // Ya se ve: no hay nada que publicar, solo lo que falta
  await userEvent.click(visible);
  await save();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Faltan 5 cosas por completar' }),
  );
  expect(screen.queryByRole('button', { name: /Publicar/ })).toBeNull();
});

it('la parte de venta solo está donde se vende, y guarda el precio con sus cuotas', async () => {
  const offer = {
    id: 'c1',
    title: 'Costura',
    price: null,
    parts: 1,
    listed: false,
    free: 0,
    sections: 0,
    trying: 0,
  };
  routes['GET /sales/offers/c1'] = () => json({ data: offer });
  routes['PUT /sales/offers/c1'] = () => json({});
  const { unmount } = render(<Settings />);
  expect(await screen.findByRole('button', { name: 'Fechas' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Venta y pagos' })).toBeNull();
  unmount();

  const teacher = render(
    <Office value={false}>
      <TemplateContext value={{ ...PLAIN, off: [] }}>
        <Settings />
      </TemplateContext>
    </Office>,
  );
  expect(await screen.findByRole('button', { name: 'Fechas' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Venta y pagos' })).toBeNull();
  teacher.unmount();

  render(
    <TemplateContext value={{ ...PLAIN, off: [] }}>
      <Settings />
    </TemplateContext>,
  );
  await userEvent.click(await screen.findByRole('button', { name: 'Venta y pagos' }));
  await userEvent.click(await screen.findByRole('button', { name: /En cuotas/ }));
  await userEvent.type(screen.getByLabelText('Precio total, en soles'), '120,50');
  await save();
  await waitFor(
    () =>
      expect(sent('PUT /sales/offers/c1')).toEqual([
        { price: '120.50', parts: 2, listed: true, free: 0 },
      ]),
    { timeout: 2000 },
  );
});

it('el alumno ve cómo va, qué sigue y cuándo empieza, y entra con una clave', async () => {
  const mine = { summary: null, teachers: ['Rosa Quiroz'], progress: 16, next: null };
  routes['GET /learn/courses'] = () =>
    json({
      can_join: true,
      data: [
        {
          ...mine,
          id: 'a',
          title: 'Costura',
          activities: { done: 1, of: 6 },
          next: { id: 'i', title: 'Telas', type: 'TEXT' },
        },
        {
          ...mine,
          id: 'b',
          title: 'Bordado',
          progress: 0,
          shut: { reason: 'STARTS', at: '2099-01-12' },
        },
      ],
    });
  routes['POST /learn/courses/join'] = () => json({ data: { id: 'k' } }, 201);
  render(<MyCourses />);
  expect(await screen.findByText('1 de 6 actividades')).toBeInTheDocument();
  expect(screen.getByText('Sigue: Telas')).toBeInTheDocument();
  expect(screen.getByText('Empieza el 12 de enero de 2099')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Entrar con una clave' }));
  await userEvent.type(screen.getByLabelText('Clave'), 'hilo');
  await userEvent.click(screen.getByRole('button', { name: 'Entrar al curso' }));
  await waitFor(() => expect(location.pathname).toBe('/cursos/k'));
  expect(sent('POST /learn/courses/join')).toEqual([{ key: 'hilo' }]);
});

it('si el curso está lleno, el alumno espera un cupo y puede dejar de esperar', async () => {
  routes['GET /learn/courses'] = () => json({ can_join: true, data: [] });
  const full = 'Este curso ya no tiene cupos.';
  routes['POST /learn/courses/join'] = () =>
    json({ message: full, errors: { key: [full], full: [full] } }, 422);
  routes['POST /learn/courses/wait'] = () =>
    json({ data: [{ id: 'k', title: 'Costura', place: 2, alone: true }] }, 201);
  routes['DELETE /learn/courses/k/wait'] = () => new Response(null, { status: 204 });
  render(<MyCourses />);
  await userEvent.click(await screen.findByRole('button', { name: 'Entrar con una clave' }));
  expect(screen.queryByRole('button', { name: 'Esperar un cupo' })).toBeNull();
  await userEvent.type(screen.getByLabelText('Clave'), 'hilo');
  await userEvent.click(screen.getByRole('button', { name: 'Entrar al curso' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Esperar un cupo' }));
  expect(await screen.findByText('Hay 1 antes que tú.')).toBeInTheDocument();
  expect(sent('POST /learn/courses/wait')).toEqual([{ key: 'hilo' }]);
  await userEvent.click(screen.getByRole('button', { name: 'Ya no esperar: Costura' }));
  await waitFor(() => expect(screen.queryByText('Costura')).toBeNull());
});

it('el recorte nunca se sale de la foto y siempre es de 16 por 9', () => {
  for (const [w, h] of [
    [4000, 1000],
    [900, 1600],
    [640, 360],
  ] as const)
    for (const zoom of [1, 2.5]) {
      const a = areaOf(w, h, zoom, 1, 1);
      expect(a.width / a.height).toBeCloseTo(16 / 9);
      expect(a.left + a.width).toBeCloseTo(w);
      expect(a.top + a.height).toBeCloseTo(h);
      expect(a.left).toBeGreaterThanOrEqual(-0.001);
      expect(a.top).toBeGreaterThanOrEqual(-0.001);
    }
  expect(fitsWide(1.78)).toBe(true);
  expect(fitsWide(1.5)).toBe(false);
});

it('cada módulo se abre a su manera, y el porcentaje se pide donde sirve', async () => {
  saved = {
    ...saved,
    sections: ['Uno', 'Dos', 'Tres'].map((title, i) => ({ id: `s${String(i)}`, title, items: [] })),
  };
  render(<Settings />);
  await userEvent.click(await screen.findByRole('button', { name: 'Cómo se estudia' }));
  await userEvent.selectOptions(screen.getByLabelText('Los módulos se abren'), 'each');
  // Al elegirlo, uno detrás de otro; el primero no espera a nadie
  expect(screen.queryByLabelText('«Uno» se abre')).toBeNull();
  expect(screen.getByLabelText('«Dos» se abre')).toHaveValue('PREVIOUS');
  expect(screen.queryByRole('option', { name: /^De pago/ })).toBeNull();
  await userEvent.selectOptions(screen.getByLabelText('«Tres» se abre'), '');
  expect(screen.queryByLabelText('«Dos» se aprueba con (%)')).toBeNull();
  const percent = screen.getByLabelText('«Uno» se aprueba con (%)');
  await userEvent.clear(percent);
  await userEvent.type(percent, '75');
  await save();
  await waitFor(
    () =>
      expect(sent('PUT /courses/c1').at(-1)).toMatchObject({
        gates: {
          s0: { with: null, percent: 75 },
          s1: { with: 'PREVIOUS', percent: 60 },
          s2: { with: null, percent: 60 },
        },
      }),
    { timeout: 2000 },
  );
});
