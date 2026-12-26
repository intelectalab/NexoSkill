import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Draft, DraftItem, ItemType } from './api';
import { asStudent } from './asStudent';
import { CourseEditor } from './CourseEditor';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let routes: Record<string, () => Response>;
const calls: { key: string; body: unknown }[] = [];
const sent = (key: string) => calls.find((c) => c.key === key)?.body;

const item = (id: string, type: ItemType, title: string, rule: object = {}): DraftItem => ({
  id,
  section_id: 's1',
  type,
  title,
  text: type === 'TEXT' || type === 'LABEL' ? `Texto de ${title}` : null,
  url: null,
  file: null,
  files: [],
  pages: [],
  questions: [],
  rule: {
    visible: true,
    required: true,
    completion: 'VIEW',
    opens_at: null,
    closes_at: null,
    after: null,
    ...rule,
  },
});
const course = (over: Partial<Draft> = {}): Draft => ({
  id: 'c1',
  title: 'Ciencias',
  summary: null,
  sequential: false,
  level: null,
  version: 1,
  published_at: null,
  has_changes: true,
  sections: [
    {
      id: 's1',
      title: 'Unidad 1',
      items: [item('a', 'TEXT', 'Lectura'), item('b', 'CERTIFICATE', 'Certificado')],
    },
    { id: 's2', title: 'Unidad 2', items: [] },
  ],
  ...over,
});

beforeEach(() => {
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
  routes = { 'GET /courses/c1': () => json({ data: course() }) };
});
afterEach(() => {
  cleanup();
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const edit = async () => {
  render(<CourseEditor id="c1" />);
  await userEvent.click(await screen.findByRole('switch', { name: 'Modo edición' }));
};

it('duplica un elemento y una sección; el certificado no', async () => {
  const copied = course();
  copied.sections[0]?.items.splice(1, 0, item('a2', 'TEXT', 'Lectura (copia)'));
  routes['POST /items/a/copy'] = () => json({ data: copied }, 201);
  routes['POST /sections/s1/copy'] = () => json({ data: copied }, 201);
  await edit();
  expect(screen.queryByRole('button', { name: 'Duplicar: Certificado' })).toBeNull();
  await userEvent.click(button('Duplicar: Lectura'));
  expect(await screen.findByRole('button', { name: 'Editar: Lectura (copia)' })).toBeVisible();
  await userEvent.click(button('Duplicar: Unidad 1'));
  await waitFor(() => expect(calls.at(-1)?.key).toBe('POST /sections/s1/copy'));
});

it('una sección se arrastra con un solo pedido, y también se mueve con botones', async () => {
  routes['POST /sections/s2/move'] = () => json({ data: course() });
  await edit();
  const data = new Map([['application/x-nexoskill-section', 's2']]);
  const dataTransfer = {
    types: [...data.keys()],
    getData: (type: string) => data.get(type) ?? '',
    files: [],
  };
  const first = button('Subir: Unidad 1').closest('section');
  if (!first) throw new Error('Sin sección');
  fireEvent.drop(first, { dataTransfer });
  await waitFor(() => expect(sent('POST /sections/s2/move')).toEqual({ position: 0 }));
  expect(calls.filter((c) => c.key.endsWith('/move'))).toHaveLength(1);
  await userEvent.click(button('Subir: Unidad 2'));
  await waitFor(() => expect(calls.at(-1)?.body).toEqual({ direction: 'up' }));
});

it('trae de otro curso lo que se marca, a la sección elegida', async () => {
  routes['GET /courses'] = () =>
    json({
      data: [
        { id: 'c1', title: 'Ciencias' },
        { id: 'c2', title: 'Biología' },
      ],
    });
  routes['GET /courses/c2'] = () =>
    json({
      data: course({
        id: 'c2',
        sections: [
          {
            id: 'x1',
            title: 'Célula',
            items: [
              item('x', 'TEXT', 'Núcleo'),
              item('y', 'LINK', 'Atlas'),
              item('z', 'CERTIFICATE', 'Certificado'),
            ],
          },
        ],
      }),
    });
  routes['POST /courses/c1/bring'] = () => json({ data: course() }, 201);
  await edit();
  await userEvent.click(button('Traer de otro curso: Unidad 2'));
  const dialog = within(screen.getByRole('dialog', { name: 'Traer a «Unidad 2»' }));
  const pick = await dialog.findByLabelText('Curso');
  expect(within(pick).queryByRole('option', { name: 'Ciencias' })).toBeNull();
  await userEvent.selectOptions(pick, 'Biología');
  await userEvent.click(await dialog.findByRole('checkbox', { name: 'Todo: Célula' }));
  expect(dialog.queryByRole('checkbox', { name: /Certificado/ })).toBeNull();
  expect(dialog.getByRole('button', { name: 'Traer 2 elementos' })).toBeEnabled();
  await userEvent.click(dialog.getByRole('checkbox', { name: /Atlas/ }));
  await userEvent.click(dialog.getByRole('button', { name: 'Traer 1 elemento' }));
  await waitFor(() =>
    expect(sent('POST /courses/c1/bring')).toEqual({
      from: 'c2',
      section_id: 's2',
      items: ['x'],
    }),
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

it('«Ver como alumno» muestra el curso sin lo oculto, abre cada cosa y no pide ni guarda nada', async () => {
  routes['GET /courses/c1'] = () =>
    json({
      data: course({
        sections: [
          {
            id: 's1',
            title: 'Unidad 1',
            items: [
              item('a', 'TEXT', 'Lectura'),
              item('h', 'TEXT', 'Secreto', { visible: false }),
              item('b', 'TEXT', 'Repaso', { after: 'a' }),
            ],
          },
          { id: 's2', title: 'Oculta', hidden: true, items: [item('c', 'TEXT', 'Otra')] },
        ],
      }),
    });
  render(<CourseEditor id="c1" />);
  await userEvent.click(await screen.findByRole('button', { name: 'Ver como alumno' }));
  const before = calls.length;
  expect(screen.getByText(/Incluye los cambios que aún no publicas/)).toBeVisible();
  expect(screen.queryByText('Secreto')).toBeNull();
  expect(screen.queryByRole('heading', { name: 'Oculta' })).toBeNull();
  expect(screen.getByText(/«Lectura»/)).toBeVisible();
  await userEvent.click(screen.getAllByRole('button', { name: 'Lectura' }).at(-1) as HTMLElement);
  expect(within(await screen.findByRole('dialog')).getByText('Texto de Lectura')).toBeVisible();
  await userEvent.click(button('Cerrar'));
  await userEvent.click(button('Volver a editar'));
  expect(button('Ver como alumno')).toBeVisible();
  expect(calls).toHaveLength(before);
});

it('la vista de alumno cierra por el mismo motivo que el servidor', () => {
  const now = new Date('2027-03-10T17:00:00Z');
  const view = (rule: object, over: Partial<Draft> = {}, opens: string | null = null) =>
    asStudent(
      course({
        sections: [
          {
            id: 's1',
            title: 'Unidad 1',
            opens_at: opens,
            items: [item('a', 'TEXT', 'Lectura'), item('b', 'TEXT', 'Repaso', rule)],
          },
        ],
        ...over,
      }),
      now,
    ).sections[0]?.items[1]?.lock;
  expect(view({})).toBeNull();
  expect(view({ opens_at: '2027-03-11T10:00:00Z' })).toMatchObject({ reason: 'OPENS' });
  expect(view({ opens_at: '2027-03-11T10:00:00Z' }, {}, '2027-03-12T10:00:00Z')).toEqual({
    reason: 'OPENS',
    at: '2027-03-12T10:00:00Z',
  });
  expect(view({ closes_at: '2027-03-09T10:00:00Z' })).toMatchObject({ reason: 'CLOSED' });
  expect(view({}, { sequential: true })).toEqual({ reason: 'AFTER', item: 'Lectura' });
  expect(view({}, { starts_on: '2027-03-12' })).toEqual({ reason: 'STARTS', at: '2027-03-12' });
});
