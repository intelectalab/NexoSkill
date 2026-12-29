import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { areaOf, fitsWide } from '../questions/crop';
import { Office } from '../permissions';
import { PLAIN, TemplateContext } from '../template';
import { CourseList } from './CourseList';
import { MyCourses } from './Learn';
import { NewCourse } from './setup/NewCourse';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let routes: Record<string, (body: unknown) => Response>;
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

beforeEach(() => {
  calls.length = 0;
  saved = {
    id: 'c1',
    title: 'Costura',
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
    'GET /schedule': () => json({ data: [] }),
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').split('?')[0] ?? ''}`;
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    calls.push({ key, body });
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

it('la tarjeta entera es el enlace, y sus acciones van aparte en un menú con teclado', async () => {
  routes['GET /courses'] = () =>
    json({
      data: [
        card({}),
        card({ id: 'b', title: 'Bordado', category: 'Arte', state: 'DRAFT', published: false }),
        card({ id: 'z', title: 'Tejido', state: 'OVER', archived: true }),
      ],
      categories: ['Arte', 'Moda'],
    });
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
  expect(screen.getByRole('link', { name: 'Tejido' })).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Estado'), '');
  await userEvent.selectOptions(screen.getByLabelText('Categoría'), 'Moda');
  expect(screen.queryByText('Bordado')).toBeNull();

  const button = screen.getByRole('button', { name: 'Acciones de Costura' });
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
  await waitFor(() => expect(location.pathname).toBe('/cursos/nuevo/n1'));
  expect(sent('POST /courses/a/copy')).toEqual([
    { title: 'Costura (copia)', starts_on: '2027-05-01' },
  ]);
});

it('con solo el nombre ya hay curso', async () => {
  routes['POST /courses'] = () => json({ data: saved }, 201);
  render(<NewCourse id={null} />);
  expect(screen.getByRole('button', { name: 'Fechas' })).toBeDisabled();
  await userEvent.type(screen.getByLabelText('Nombre del curso'), 'Costura');
  await userEvent.click(screen.getByRole('button', { name: 'Crear y seguir configurando' }));
  await waitFor(() => expect(location.pathname).toBe('/cursos/nuevo/c1'));
  expect(sent('POST /courses')).toEqual([{ title: 'Costura' }]);
});

it('guarda solo, junta lo que se escribió y se pasa de un paso a otro en cualquier orden', async () => {
  render(<NewCourse id="c1" />);
  await userEvent.type(await screen.findByLabelText('Categoría'), 'Moda');
  await userEvent.selectOptions(screen.getByLabelText('Nivel'), 'BASIC');
  await userEvent.click(screen.getByRole('button', { name: 'Fechas' }));
  await waitFor(() =>
    expect(sent('PUT /courses/c1')).toEqual([{ category: 'Moda', difficulty: 'BASIC' }]),
  );
  await userEvent.click(screen.getByLabelText(/^Sin fecha de fin/));
  expect(screen.queryByLabelText('Termina')).toBeNull();
  await waitFor(() => expect(sent('PUT /courses/c1')).toHaveLength(2), { timeout: 2000 });
  expect(sent('PUT /courses/c1')[1]).toEqual({ access_days: 90, ends_on: null });
  expect(screen.getByText('Guardado')).toBeInTheDocument();
});

it('un dato mal escrito no detiene a los demás', async () => {
  routes['PUT /courses/c1'] = (body) =>
    'enroll_key' in (body as object)
      ? json(
          { message: 'x', errors: { enroll_key: ['Otro curso ya usa esa clave. Elige otra.'] } },
          422,
        )
      : json({ data: { ...saved, ...(body as object) } });
  render(<NewCourse id="c1" />);
  await userEvent.click(await screen.findByRole('button', { name: 'Quién entra' }));
  await userEvent.click(screen.getByLabelText('Con una clave de inscripción'));
  await userEvent.type(screen.getByLabelText('Clave'), 'hilo');
  await userEvent.type(screen.getByLabelText('Cupos (opcional)'), '20');
  expect(
    await screen.findByText('Otro curso ya usa esa clave. Elige otra.', {}, { timeout: 2000 }),
  ).toBeInTheDocument();
  await waitFor(() => expect(sent('PUT /courses/c1')).toContainEqual({ seats: 20 }));
});

it('escribir el número de módulos no quita ninguno a medio escribir', async () => {
  render(<NewCourse id="c1" />);
  await userEvent.click(await screen.findByRole('button', { name: 'Cómo se estudia' }));
  const field = screen.getByLabelText('Módulos');
  await userEvent.clear(field);
  await userEvent.type(field, '12');
  expect(sent('PUT /courses/c1')).toEqual([]);
  await userEvent.tab();
  await waitFor(() => expect(sent('PUT /courses/c1')).toEqual([{ modules: 12 }]), {
    timeout: 2000,
  });
});

it('al final dice qué falta, y publicar lleva al curso', async () => {
  routes['POST /courses/c1/publish'] = () => json({ data: { version: 1 } });
  render(<NewCourse id="c1" />);
  await userEvent.click(await screen.findByRole('button', { name: 'Revisar y publicar' }));
  expect(screen.getByText('«Unidad 1» no tiene contenido')).toBeInTheDocument();
  expect(screen.getByText('La fecha de inicio')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Publicar' }));
  await waitFor(() => expect(location.pathname).toBe('/cursos/c1'));
});

it('el paso de venta solo está donde se vende, y guarda el precio con sus cuotas', async () => {
  const offer = {
    id: 'c1',
    title: 'Costura',
    price: null,
    parts: 1,
    listed: false,
    featured: false,
    free: 0,
    sections: 0,
    trying: 0,
  };
  routes['GET /sales/offers/c1'] = () => json({ data: offer });
  routes['PUT /sales/offers/c1'] = () => json({});
  const { unmount } = render(<NewCourse id="c1" />);
  expect(await screen.findByRole('button', { name: 'Fechas' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Venta y pagos' })).toBeNull();
  unmount();

  const teacher = render(
    <Office value={false}>
      <TemplateContext value={{ ...PLAIN, off: [] }}>
        <NewCourse id="c1" />
      </TemplateContext>
    </Office>,
  );
  expect(await screen.findByRole('button', { name: 'Fechas' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Venta y pagos' })).toBeNull();
  teacher.unmount();

  render(
    <TemplateContext value={{ ...PLAIN, off: [] }}>
      <NewCourse id="c1" />
    </TemplateContext>,
  );
  await userEvent.click(await screen.findByRole('button', { name: 'Venta y pagos' }));
  await userEvent.click(await screen.findByRole('button', { name: /En cuotas/ }));
  await userEvent.type(screen.getByLabelText('Precio total, en soles'), '120,50');
  await waitFor(
    () =>
      expect(sent('PUT /sales/offers/c1')).toEqual([
        { price: '120.50', parts: 2, listed: true, free: 0, featured: false },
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
  render(<NewCourse id="c1" />);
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
