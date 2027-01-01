import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Office } from '../../permissions';
import { PLAIN, TemplateContext } from '../../template';
import type { Draft, DraftItem, ItemInput, Participant } from '../api';
import { asStudent } from '../asStudent';
import { CourseContent } from '../CourseContent';
import { ItemForm } from '../ItemForm';
import { Paths } from '../Paths';
import { Participants } from '../Participants';
import { texts } from '../texts';
import { AddPeople } from './AddPeople';

const json = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status });
let routes: Record<string, () => Response>;
const calls: { key: string; body: unknown }[] = [];
const sent = (key: string) => calls.filter((c) => c.key === key).map((c) => c.body);
const button = (name: string | RegExp) => screen.getByRole('button', { name });

beforeEach(() => {
  calls.length = 0;
  localStorage.clear();
  sessionStorage.clear();
  Element.prototype.scrollIntoView = () => undefined;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').split('?')[0] ?? ''}`;
    calls.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : null });
    const route = routes[key];
    return route ? Promise.resolve(route()) : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const rule = {
  visible: true,
  required: true,
  completion: 'VIEW' as const,
  opens_at: null,
  closes_at: null,
  after: null,
};
const item = (id: string, title: string, type = 'TEXT', over = {}) =>
  ({
    ...{ id, section_id: 's1', type, title, text: 'x', url: null, file: null },
    ...{ files: [], pages: [], questions: [], rule: { ...rule, ...over } },
  }) as unknown as DraftItem;
const course = (over: Partial<Draft> = {}): Draft =>
  ({
    ...{ id: 'c1', title: 'Costura', summary: null, sequential: false, level: null, version: 1 },
    groups: [{ id: 'g1', name: 'Tarde' }],
    sections: [
      { id: 's1', title: 'Inicio', items: [item('i1', 'Telas'), item('i2', 'Molde', 'QUIZ')] },
      { id: 's2', title: 'Taller', items: [item('i3', 'Vestido')] },
    ],
    ...over,
  }) as unknown as Draft;

const student = (id: string, over: Partial<Participant> = {}): Participant => ({
  ...{ id, first_name: id, last_name: 'Quispe', email: `${id}@uno.test`, code: null },
  ...{ status: 'ACTIVE', method: 'person', since: '2027-03-01T10:00:00Z' },
  ...{ starts_on: null, ends_on: null, progress: 40 },
  ...over,
});

it('cada participante con su papel, cómo entró, sus fechas y su estado', async () => {
  routes = {
    'GET /courses/c1/participants': () =>
      json({
        staff: [
          {
            ...{ id: 'd', first_name: 'Rosa', last_name: 'Díaz' },
            email: 'd@uno.test',
            code: null,
            role: 'TEACHER',
          },
        ],
        can_choose_staff: true,
        students: [
          student('Ana', { ends_on: '2027-03-31', method: 'key' }),
          student('Beto', { status: 'CANCELLED' }),
        ],
        groups: [],
      }),
    'GET /groups': () => json([]),
    'PUT /courses/c1/staff/d': () => new Response(null, { status: 204 }),
    'PUT /courses/c1/participants/Ana': () => new Response(null, { status: 204 }),
  };
  render(<Participants course={course()} onChange={() => undefined} />);
  const ana = within((await screen.findByText('Quispe, Ana')).closest('li') as HTMLElement);
  expect(ana.getByText('Con la clave')).toBeInTheDocument();
  expect(ana.getByText(/^Hasta el 31 mar( 2027)?$/)).toBeInTheDocument();
  expect(ana.getByText('Activo')).toBeInTheDocument();
  // Quien salió no se pierde: aparece al pedirlo
  expect(screen.queryByText('Quispe, Beto')).toBeNull();
  await userEvent.selectOptions(screen.getByLabelText('Estado'), 'CANCELLED');
  expect(screen.getByText('Quispe, Beto')).toBeInTheDocument();
  expect(screen.queryByText('Quispe, Ana')).toBeNull();
  await userEvent.selectOptions(screen.getByLabelText('Estado'), 'IN');

  // Cada forma de entrar dice si está encendida
  expect(screen.getByRole('switch', { name: 'Por su cuenta' })).toHaveTextContent('Apagada');
  await userEvent.click(screen.getByRole('switch', { name: 'Con una clave' }));
  expect(screen.getByRole('switch', { name: 'Con una clave' })).toHaveTextContent('Encendida');

  await userEvent.click(button('Opciones de Díaz, Rosa'));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Poner como tutor' }));
  await vi.waitFor(() => expect(sent('PUT /courses/c1/staff/d')).toEqual([{ role: 'TUTOR' }]));

  await userEvent.click(await screen.findByRole('button', { name: 'Opciones de Quispe, Ana' }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Cambiar fechas' }));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.clear(dialog.getByLabelText('Entra hasta (opcional)'));
  await userEvent.click(dialog.getByRole('button', { name: 'Guardar' }));
  await vi.waitFor(() =>
    expect(sent('PUT /courses/c1/participants/Ana')).toEqual([{ starts_on: null, ends_on: null }]),
  );
});

it('a una actividad se le piden varias condiciones, todas o cualquiera', async () => {
  routes = { 'PUT /items/i3': () => json(course()) };
  render(
    <ItemForm
      course={course()}
      sectionId="s2"
      type="TEXT"
      item={{ ...item('i3', 'Vestido'), section_id: 's2' }}
      onSaved={() => undefined}
      onClose={() => undefined}
    />,
  );
  await userEvent.click(screen.getByText('Más opciones'));
  await userEvent.click(button('Agregar condición'));
  const one = within(screen.getByRole('group', { name: 'Condición 1' }));
  // No se puede esperar a sí misma
  expect(one.queryByRole('option', { name: 'Vestido' })).toBeNull();
  await userEvent.selectOptions(one.getByLabelText('Actividad'), 'Telas');
  expect(screen.queryByLabelText('Se abre cuando se cumplen')).toBeNull();
  await userEvent.click(button('Agregar condición'));
  const two = within(screen.getByRole('group', { name: 'Condición 2' }));
  await userEvent.selectOptions(two.getByLabelText('Qué se pide'), 'Sacar una nota');
  // Solo lo que lleva nota
  expect(two.queryByRole('option', { name: 'Telas' })).toBeNull();
  await userEvent.selectOptions(two.getByLabelText('Actividad'), 'Molde');
  await userEvent.selectOptions(
    screen.getByLabelText('Se abre cuando se cumplen'),
    'Cualquiera de ellas',
  );
  await userEvent.click(button('Guardar en el curso'));
  await vi.waitFor(() => expect(sent('PUT /items/i3')).toHaveLength(1));
  expect((sent('PUT /items/i3')[0] as ItemInput).rule.conditions).toEqual({
    join: 'ANY',
    list: [
      { kind: 'DONE', item: 'i1' },
      { kind: 'GRADE', item: 'i2', min: 70, max: null },
    ],
  });
});

it('una sección entera también, y quien enseña lo lee en su lugar', async () => {
  const done = { join: 'ALL' as const, list: [{ kind: 'DONE' as const, item: 'i1' }] };
  const base = course();
  const asked = course({
    sections: base.sections.map((s) => (s.id === 's2' ? { ...s, conditions: done } : s)),
  });
  routes = { 'PUT /sections/s2/conditions': () => json(asked) };
  const onChange = vi.fn();
  const show = (draft: Draft) => (
    <CourseContent
      course={draft}
      level="SCHOOL"
      edits
      editing
      onEditing={() => undefined}
      onForm={() => undefined}
      onChange={onChange}
    />
  );
  const { rerender } = render(show(base));
  await userEvent.click(button('Condiciones para abrirse: Taller'));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.click(dialog.getByRole('button', { name: 'Agregar condición' }));
  expect(dialog.queryByRole('option', { name: 'Vestido' })).toBeNull();
  await userEvent.selectOptions(dialog.getByLabelText('Actividad'), 'Telas');
  await userEvent.click(dialog.getByRole('button', { name: 'Guardar' }));
  await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith(asked));
  expect(sent('PUT /sections/s2/conditions')).toEqual([{ conditions: done }]);
  rerender(show(asked));
  expect(screen.getByText('Se abre al terminar «Telas»')).toBeInTheDocument();
});

it('el alumno lee en palabras lo que le falta', () => {
  const base = { min: null, max: null, at: null, group: null, item: null };
  const says = (any: boolean, ...missing: object[]) =>
    texts.learn
      .locked({
        reason: 'CONDITIONS',
        any,
        missing: missing.map((m) => ({ ...base, ...m })) as never,
      })
      .replaceAll('\u00a0', ' ');
  const done = { kind: 'DONE', item: 'Telas' };
  const grade = { kind: 'GRADE', item: 'Molde', min: 70 };
  expect(says(false, done, grade)).toBe(
    'Se abre al terminar «Telas» y sacar 70 % o más en «Molde»',
  );
  expect(says(true, done, { ...grade, max: 90 })).toBe(
    'Se abre al terminar «Telas» o sacar entre 70 y 90 % en «Molde»',
  );
  expect(says(false, { kind: 'GROUP', group: 'Tarde' })).toBe('Se abre al ser de la sección Tarde');
});

it('«Ver como alumno» cierra lo mismo que cerrará el servidor', () => {
  const now = new Date('2027-03-10T12:00:00Z');
  const look = (list: object[], join = 'ALL') =>
    asStudent(
      course({
        sections: [
          {
            id: 's1',
            title: 'Inicio',
            items: [
              item('i1', 'Telas'),
              item('i3', 'Vestido', 'TEXT', { conditions: { join, list } }),
            ],
          },
        ],
      }),
      now,
    ).sections[0]?.items[1]?.lock;
  const past = { kind: 'FROM', at: '2027-03-01T00:00:00Z' };
  expect(look([{ kind: 'DONE', item: 'i1' }])).toMatchObject({ reason: 'CONDITIONS', any: false });
  expect(look([past])).toBeNull();
  expect(look([past, { kind: 'DONE', item: 'i1' }], 'ANY')).toBeNull();
  // Algo que ya no está en el curso no detiene a nadie
  expect(look([{ kind: 'DONE', item: 'borrado' }])).toBeNull();
});

it('después de agregar a alguien, el papel y las fechas no preguntan al cerrar; una lista sin enviar, sí', async () => {
  const onClose = vi.fn();
  render(
    <AddPeople
      courseId="c1"
      staff
      students
      inside={[]}
      onAdded={() => undefined}
      onClose={onClose}
    />,
  );
  const [role] = screen.getAllByRole('combobox');
  await userEvent.selectOptions(role as HTMLElement, 'TUTOR');
  await userEvent.selectOptions(role as HTMLElement, 'STUDENT');
  await userEvent.click(screen.getByText('Más opciones'));
  await userEvent.type(screen.getByLabelText(/^Entra desde/), '2027-03-01');
  await userEvent.click(button('Cerrar'));
  expect(onClose).toHaveBeenCalledTimes(1);
  await userEvent.type(screen.getByLabelText(texts.people.paste), 'ana@uno.test');
  await userEvent.click(button('Cerrar'));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('alertdialog')).toBeInTheDocument();
});

it('una ruta avisa que los cursos nuevos de una categoría no entran solos, y vacía ofrece crear la primera', async () => {
  routes = {
    'GET /paths': () => json([]),
    'GET /courses': () => json([{ id: 'c1', title: 'Costura', category: 'Moda', published: true }]),
  };
  render(<Paths />);
  await screen.findByText(/Todavía no hay rutas/);
  await userEvent.click(screen.getAllByRole('button', { name: 'Nueva ruta' })[1] as HTMLElement);
  expect(await screen.findByText(/no entran solos/)).toBeInTheDocument();
});

it('al matricular a mano en un curso por módulos se elige cómo paga, y lo normal es cobrar', async () => {
  const eva = { id: 'eva', first_name: 'Eva', last_name: 'Soto', email: 'e@uno.test', code: null };
  routes = {
    'GET /course-people': () => json([eva]),
    'GET /groups': () => json([{ id: 'g1', name: 'Tarde', members: 3, courses: [] }]),
    'GET /courses/c1/participants': () =>
      json({
        ...{ staff: [], can_choose_staff: false, groups: [], in_parts: 'MODULES' },
        students: [student('Ana', { no_order: true }), student('Luz', { no_order: false })],
      }),
    'GET /sales/offers/c1': () =>
      json({
        modules: {
          calendar: [
            { part: 0, opens: ['Bienvenida'] },
            { part: 1, opens: ['Módulo 1'] },
            { part: 2, opens: ['Módulo 2'] },
          ],
        },
      }),
    'POST /sales/receipts': () => json({ id: 'r1' }),
    'POST /courses/c1/participants': () => json({ added: 1, unknown: [] }),
    'POST /courses/c1/groups': () => json({ added: 3 }),
  };
  render(
    <TemplateContext value={{ ...PLAIN, off: [] }}>
      <Participants course={course()} onChange={() => undefined} />
    </TemplateContext>,
  );
  const ana = (await screen.findByText('Quispe, Ana')).closest('li') as HTMLElement;
  expect(within(ana).getByText('Sin orden')).toBeVisible();
  expect(screen.getAllByText('Sin orden')).toHaveLength(1);

  // Una sección entera
  await userEvent.selectOptions(await screen.findByLabelText('Agregar sección'), 'g1');
  await userEvent.click(button('Agregar'));
  expect(screen.getByLabelText('Cómo paga')).toHaveValue('MODULES');
  expect(sent('POST /courses/c1/groups')).toEqual([]);
  // La otra salida abre la venta con el curso ya puesto
  expect(button('Crear la orden de venta')).toBeVisible();
  await userEvent.click(button('Matricular'));
  await vi.waitFor(() =>
    expect(sent('POST /courses/c1/groups')).toEqual([{ group_id: 'g1', charge: 'MODULES' }]),
  );

  await userEvent.click(button('Agregar personas'));
  // Aquí se elige en la misma ventana: ni un paso más. Lo que ya pagó dice con qué
  expect(screen.queryByLabelText('Cómo pagó')).toBeNull();
  await userEvent.selectOptions(screen.getByLabelText('Cómo paga'), 'PAID');
  expect(screen.getByLabelText('Cómo pagó')).toHaveValue('CASH');
  await userEvent.type(screen.getByLabelText(/^Buscar alumno por/), 'eva');
  await userEvent.click(await screen.findByRole('button', { name: /Agregar.*Eva/ }));
  await vi.waitFor(() =>
    expect(sent('POST /courses/c1/participants')).toEqual([
      expect.objectContaining({ student_ids: ['eva'], charge: 'PAID', method: 'CASH' }),
    ]),
  );
});

it('al matricular a mano se dice hasta qué cuota pagó, con su comprobante', async () => {
  const eva = { id: 'eva', first_name: 'Eva', last_name: 'Soto', email: 'e@uno.test', code: null };
  const opens = [['Bienvenida'], ['Módulo 1'], ['Módulo 2']];
  routes = {
    'GET /course-people': () => json([eva]),
    'GET /sales/offers/c1': () =>
      json({ modules: { calendar: opens.map((o, part) => ({ part, opens: o })) } }),
    'POST /sales/receipts': () => json({ id: 'r1' }),
    'POST /courses/c1/participants': () => json({ added: 1, unknown: [] }),
  };
  render(
    <TemplateContext value={{ ...PLAIN, off: [] }}>
      <AddPeople
        {...{ courseId: 'c1', staff: false, students: true, inside: [], inParts: 'MODULES' }}
        onAdded={() => undefined}
        onClose={() => undefined}
      />
    </TemplateContext>,
  );
  // Todas las cuotas es «todo el curso»: no se ofrece dos veces
  await screen.findByRole('option', { name: 'Pagó hasta la cuota 1 · Módulo 1' });
  expect(screen.queryByRole('option', { name: /cuota 2/ })).toBeNull();
  await userEvent.selectOptions(screen.getByLabelText('Cómo paga'), 'U2');
  await userEvent.selectOptions(screen.getByLabelText('Cómo pagó'), 'YAPE');
  await userEvent.upload(
    screen.getByLabelText('Comprobante, opcional'),
    new File(['x'], 'voucher.png', { type: 'image/png' }),
  );
  expect(await screen.findByText('Comprobante listo.')).toBeVisible();
  await userEvent.type(screen.getByLabelText(/^Buscar alumno por/), 'eva');
  await userEvent.click(await screen.findByRole('button', { name: /Agregar.*Eva/ }));
  await vi.waitFor(() =>
    expect(sent('POST /courses/c1/participants')).toEqual([
      expect.objectContaining({ charge: 'UNTIL', paid: 2, method: 'YAPE', receipt: 'r1' }),
    ]),
  );
  // El comprobante era de esa persona: la siguiente empieza sin él
  await vi.waitFor(() => expect(screen.queryByText('Comprobante listo.')).toBeNull());
});

it('un docente recibe el aviso, pero no el camino a las ventas', async () => {
  const eva = { id: 'eva', first_name: 'Eva', last_name: 'Soto', email: 'e@uno.test', code: null };
  routes = {
    'GET /course-people': () => json([eva]),
    'POST /courses/c1/participants': () => json({ added: 1, unknown: [] }),
  };
  render(
    <Office value={false}>
      <TemplateContext value={{ ...PLAIN, off: [] }}>
        <AddPeople
          {...{ courseId: 'c1', staff: false, students: true, inside: [], inParts: 'PARTS' }}
          onAdded={() => undefined}
          onClose={() => undefined}
        />
      </TemplateContext>
    </Office>,
  );
  await userEvent.type(screen.getByLabelText(/^Buscar alumno por/), 'eva');
  await userEvent.click(await screen.findByRole('button', { name: /Agregar.*Eva/ }));
  expect(screen.getByText(/se vende en cuotas/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Crear la orden de venta' })).toBeNull();
  await userEvent.click(button('Matricular sin pagar'));
  await vi.waitFor(() => expect(sent('POST /courses/c1/participants')).toHaveLength(1));
});
