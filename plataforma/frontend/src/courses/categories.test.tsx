import {
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { CatalogCourse } from '../sales/api';
import { Explore } from '../sales/Explore';
import { areaOptions, within as inside } from './areas';
import { Categories } from './Categories';
import { CategoryField } from './setup/CategoryField';

type Route = (body: unknown) => Response;
let routes: Record<string, Route>;
const calls: { key: string; body: unknown }[] = [];
const sent = (key: string) => calls.filter((c) => c.key === key).map((c) => c.body);
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const one = (id: string, name: string, courses: number, parent: string | null = null) => ({
  id,
  name,
  path: parent ? `Ciencias › ${name}` : name,
  parent,
  drawing: null,
  courses,
});
const list = [
  one('c', 'Ciencias', 2),
  one('q', 'Química', 4, 'c'),
  one('f', 'Física', 1, 'c'),
  one('e', 'Excel', 23),
  one('x', 'Exxcel', 1),
];
const nothing = {
  plans: 0,
  bundles: 0,
  announcements: 0,
  popups: 0,
  words: 0,
  interests: 0,
  tests: 0,
};
const alike = () =>
  json(
    {
      code: 'ALIKE',
      message: 'x',
      alike: [{ id: 'e', name: 'Excel', path: 'Excel', courses: 23 }],
    },
    409,
  );

beforeEach(() => {
  calls.length = 0;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  routes = { 'GET /course-categories': () => json({ data: list }) };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '')}`;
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
  vi.unstubAllGlobals();
});

function Picker({ start = '', known = null }: { start?: string; known?: string[] | null }) {
  const [value, setValue] = useState(start);
  return (
    <>
      <CategoryField value={value} known={known} onChange={setValue} />
      <button type="button">otro</button>
      <output>{value === '' ? 'ninguna' : value}</output>
    </>
  );
}
const field = () => screen.getByRole('combobox', { name: 'Categoría' });
const names = () => screen.getAllByRole('option').map((o) => o.textContent);

it('el selector muestra cada una con sus cursos y las de adentro, y «Crear categoría» al final', async () => {
  render(<Picker start="Química" />);
  await waitFor(() => expect(field()).toHaveValue('Ciencias › Química'));
  await userEvent.click(field());
  expect(names()).toEqual([
    'Sin categoría',
    'Ciencias2 cursos',
    'Química4 cursos',
    'Física1 curso',
    'Excel23 cursos',
    'Exxcel1 curso',
    'Crear categoría',
  ]);
  // Sin tilde también se encuentra, y Enter la elige sin enviar el formulario
  await userEvent.clear(field());
  await userEvent.type(field(), 'fisi');
  expect(names()).toEqual(['Física1 curso', 'Crear «fisi»']);
  expect(screen.getByRole('status')).toHaveTextContent('Química');
  await userEvent.keyboard('{Enter}');
  expect(screen.getByRole('status')).toHaveTextContent('Física');
  expect(screen.queryByRole('listbox')).toBeNull();
  // Con las flechas, y Escape la deja como estaba
  await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}');
  expect(screen.getByRole('status')).toHaveTextContent('Excel');
  await userEvent.type(field(), 'zz{Escape}');
  expect(screen.getByRole('status')).toHaveTextContent('Excel');
  expect(sent('POST /course-categories')).toEqual([]);
});

it('una búsqueda a medias no crea nada al salir del campo', async () => {
  render(<Picker />);
  await waitFor(() => expect(calls).toHaveLength(1));
  await userEvent.click(field());
  await userEvent.type(field(), 'qui');
  await userEvent.click(screen.getByRole('button', { name: 'otro' }));
  expect(field()).toHaveValue('');
  expect(screen.getByRole('status')).toHaveTextContent('ninguna');
  expect(sent('POST /course-categories')).toEqual([]);
});

it('al escribir una parecida pregunta, con sus cursos, si se quería la otra', async () => {
  routes['POST /course-categories'] = (body) =>
    (body as { sure: boolean }).sure ? json({ data: list, name: 'Exccel' }) : alike();
  render(<Picker />);
  await waitFor(() => expect(calls).toHaveLength(1));
  await userEvent.type(field(), 'Exccel');
  await userEvent.click(screen.getByRole('button', { name: 'otro' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Ya existe «Excel» con 23 cursos. ¿Querías esa?',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Usar «Excel»' }));
  expect(screen.getByRole('status')).toHaveTextContent('Excel');
  expect(screen.queryByRole('alert')).toBeNull();
  // Y se puede crear igual
  await userEvent.clear(field());
  await userEvent.type(field(), 'Exccel{Enter}');
  await userEvent.click(await screen.findByRole('button', { name: 'Crear «Exccel» igual' }));
  await waitFor(() =>
    expect(sent('POST /course-categories').at(-1)).toEqual({
      name: 'Exccel',
      drawing: null,
      sure: true,
    }),
  );
  expect(sent('POST /course-categories')).toHaveLength(3);
  expect(screen.getByRole('status')).toHaveTextContent('Exccel');
});

it('«Crear categoría» deja escribir una que empieza como otra, y se puede volver a la lista', async () => {
  routes['POST /course-categories'] = () => json({ data: list, name: 'Fís' });
  render(<Picker />);
  await waitFor(() => expect(calls).toHaveLength(1));
  await userEvent.click(field());
  await userEvent.click(screen.getByRole('option', { name: 'Crear categoría' }));
  const fresh = screen.getByLabelText('Nueva categoría');
  expect(fresh).toHaveFocus();
  await userEvent.click(screen.getByRole('button', { name: 'Volver a la lista' }));
  expect(field()).toBeInTheDocument();
  await userEvent.click(field());
  await userEvent.click(screen.getByRole('option', { name: 'Crear categoría' }));
  await userEvent.type(screen.getByLabelText('Nueva categoría'), 'Fís{Enter}');
  await waitFor(() =>
    expect(sent('POST /course-categories')).toEqual([{ name: 'Fís', drawing: null, sure: false }]),
  );
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Fís'));
});

it('se ordenan arrastrando y con las flechas, y la madre se mueve con las de adentro', async () => {
  routes['PUT /course-categories/order'] = (body) =>
    json({ data: (body as { ids: string[] }).ids.map((id) => list.find((c) => c.id === id)) });
  render(<Categories onClose={() => undefined} />);
  const row = (name: string) => screen.getByText(name).closest('li') as HTMLElement;
  await screen.findByText('Ciencias');
  const drag = (from: string, to: string) => {
    const start = createEvent.dragStart(row(from));
    Object.defineProperty(start, 'dataTransfer', { value: { setData: () => undefined } });
    fireEvent(row(from), start);
    fireEvent.dragOver(row(to));
    fireEvent.drop(row(to));
  };
  drag('Ciencias', 'Excel');
  await waitFor(() =>
    expect(sent('PUT /course-categories/order')).toEqual([{ ids: ['e', 'c', 'q', 'f', 'x'] }]),
  );
  // Entre las de adentro, sí; de adentro hacia fuera, no: eso se decide en «Va dentro de»
  drag('Química', 'Exxcel');
  await userEvent.click(screen.getByRole('button', { name: 'Subir: Física' }));
  await waitFor(() =>
    expect(sent('PUT /course-categories/order')).toEqual([
      { ids: ['e', 'c', 'q', 'f', 'x'] },
      { ids: ['e', 'c', 'f', 'q', 'x'] },
    ]),
  );
});

it('la que tiene cursos no se elimina: se une con otra, y dice con números qué pasa', async () => {
  routes['GET /course-categories/x/uses'] = () =>
    json({ data: { ...nothing, plans: 2, announcements: 1 } });
  routes['GET /course-categories/e/uses'] = () => json({ data: { ...nothing, bundles: 1 } });
  routes['POST /course-categories/x/merge'] = () => json({ data: list.slice(0, 4) });
  render(<Categories onClose={() => undefined} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Eliminar: Exxcel' }));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByText(/«Exxcel» tiene 1 curso, y por eso no se elimina/)).toBeInTheDocument();
  expect(dialog.getByRole('button', { name: 'Sí, unirlas' })).toBeDisabled();
  await userEvent.selectOptions(dialog.getByLabelText('¿Con cuál?'), 'e');
  const told = await dialog.findByRole('status');
  expect(told).toHaveTextContent('Pasa 1 curso a «Excel», que queda con 24.');
  expect(told).toHaveTextContent(
    'También pasa a «Excel» lo que usaba esta categoría: 2 planes de venta y 1 anuncio.',
  );
  expect(told).toHaveTextContent(
    'Lo que vendía esta categoría venderá todos los cursos de «Excel».',
  );
  expect(told).toHaveTextContent(
    'Sus cursos se venden también en lo que ya vende «Excel»: 1 paquete.',
  );
  expect(told).toHaveTextContent('No se puede deshacer.');
  await userEvent.click(dialog.getByRole('button', { name: 'Sí, unirlas' }));
  await waitFor(() => expect(sent('POST /course-categories/x/merge')).toEqual([{ into: 'e' }]));
  expect(await screen.findByText('Excel')).toBeInTheDocument();
  expect(screen.queryByText('Exxcel')).toBeNull();
});

it('al ponerla dentro de otra que se vende, lo avisa antes de guardar', async () => {
  routes['GET /course-categories/c/uses'] = () => json({ data: { ...nothing, plans: 1 } });
  routes['PUT /course-categories/e'] = () => json({ data: list });
  render(<Categories onClose={() => undefined} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Cambiar: Excel' }));
  await userEvent.selectOptions(screen.getByLabelText('Va dentro de'), 'c');
  expect(await screen.findByRole('status')).toHaveTextContent(
    '«Ciencias» ya se usa en 1 plan de venta: también valdrá para los cursos de esta.',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() =>
    expect(sent('PUT /course-categories/e')).toEqual([
      { name: 'Excel', drawing: null, parent: 'c' },
    ]),
  );
});

it('en la pantalla de categorías también pregunta antes de crear una parecida', async () => {
  routes['POST /course-categories'] = alike;
  render(<Categories onClose={() => undefined} />);
  await userEvent.type(await screen.findByLabelText('Nueva categoría'), 'Ecxel{Enter}');
  expect(await screen.findByRole('alert')).toHaveTextContent('Ya existe «Excel» con 23 cursos.');
  await userEvent.click(screen.getByRole('button', { name: 'Usar «Excel»' }));
  expect(screen.getByLabelText('Nueva categoría')).toHaveValue('');
});

it('filtrar por la madre incluye las de adentro', () => {
  const areas = [{ name: 'Ciencias' }, { name: 'Química', parent: 'Ciencias' }, { name: 'Danza' }];
  expect(inside(areas, 'Ciencias')).toEqual(['Ciencias', 'Química']);
  expect(inside(areas, 'Química')).toEqual(['Química']);
  expect(Object.keys(areaOptions(areas))).toEqual(['Ciencias', 'Química', 'Danza']);
});

it('en el catálogo, la madre junta los cursos de las de adentro y lleva a cada una', () => {
  const course = (id: string, category: string) =>
    ({ id, title: `Curso ${id}`, category, difficulty: null }) as unknown as CatalogCourse;
  const courses = [course('1', 'Química'), course('2', 'Ciencias'), course('3', 'Danza')];
  const order = [
    { name: 'Ciencias', drawing: 'flor' },
    { name: 'Química', drawing: null, parent: 'Ciencias' },
    { name: 'Danza', drawing: 'flor' },
  ];
  const show = (area: string | null) => (
    <Explore
      courses={courses}
      order={order}
      area={area}
      card={(c) => <li key={c.id}>{c.title}</li>}
    />
  );
  const { rerender } = render(show(null));
  expect(screen.getByRole('link', { name: /Ciencias/ })).toHaveTextContent('2 cursos');
  expect(screen.queryByRole('link', { name: /Química/ })).toBeNull();
  rerender(show('Ciencias'));
  expect(screen.getByText('Curso 1')).toBeInTheDocument();
  expect(screen.queryByText('Curso 3')).toBeNull();
  expect(screen.getByRole('link', { name: 'Química' })).toHaveAttribute(
    'href',
    '/catalogo/area/Qu%C3%ADmica',
  );
  rerender(show('Química'));
  expect(screen.queryByText('Curso 2')).toBeNull();
  expect(screen.getByRole('link', { name: 'Ciencias' })).toBeInTheDocument();
});
