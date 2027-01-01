import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Announcements } from './Announcements';
import { EntryNotice } from './EntryNotice';
import { Goes } from './Goes';

let routes: Record<string, unknown>;
const calls: { key: string; body: Record<string, unknown> }[] = [];
const sent = (key: string) => calls.filter((c) => c.key === key).map((c) => c.body);
const one = {
  id: 'n1',
  title: 'Aniversario',
  body: 'Ven',
  audience: 'ALL',
  course: null,
  course_id: null,
  category: null,
  category_id: null,
  author: 'Marta',
  at: '2026-12-20T10:00:00Z',
  until: null,
  mine: true,
  spoken: null,
  popup: true,
  waits: false,
  goes_to: null,
  goes_text: null,
  acks: null,
  acked: null,
};
beforeEach(() => {
  calls.length = 0;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  routes = {
    'GET /announcements': [],
    'GET /announcements?course=c1': [],
    'POST /announcements': [],
    'GET /courses?q=': [
      { id: 'c1', title: 'Biología' },
      { id: 'c2', title: 'Pintura' },
    ],
    'GET /course-categories': [
      { id: 'k1', name: 'Ciencias', drawing: null, courses: 1 },
      { id: 'k2', name: 'Vacía', drawing: null, courses: 0 },
    ],
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    // La primera página se escribe como la lista entera
    const path = url
      .replace('/api/v1', '')
      .replace('?page=1&', '?')
      .replace(/\?page=1$/, '');
    const key = `${init.method ?? 'GET'} ${path}`;
    calls.push({
      key,
      body: typeof init.body === 'string' ? (JSON.parse(init.body) as never) : {},
    });
    if (key.endsWith('/close')) return Promise.resolve(new Response(null, { status: 204 }));
    return key in routes
      ? Promise.resolve(new Response(JSON.stringify({ data: routes[key] })))
      : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});
afterEach(() => {
  cleanup();
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});
const open = async () => {
  await userEvent.click(
    (await screen.findAllByRole('button', { name: 'Escribir un anuncio' }))[0] as HTMLElement,
  );
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.type(await dialog.findByLabelText('Título'), 'Feria');
  await userEvent.type(dialog.getByLabelText('Anuncio'), 'El jueves');
  return dialog;
};

it('dentro de un curso no pregunta para quién es, y el alumno puede confirmar', async () => {
  render(<Announcements role="TEACHER" course={{ id: 'c1', title: 'Biología' }} />);
  expect(await screen.findByText('Todavía no hay anuncios en este curso.')).toBeVisible();
  const dialog = await open();
  expect(dialog.queryByLabelText('Para quién')).toBeNull();
  await userEvent.click(dialog.getByLabelText('Pedir que confirmen que lo leyeron'));
  await userEvent.click(dialog.getByRole('button', { name: 'Publicar anuncio' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(sent('POST /announcements')).toMatchObject([
    {
      course_id: 'c1',
      category_id: null,
      audience: 'STUDENTS',
      needs_ack: true,
      goes_to: null,
      from: null,
    },
  ]);
  expect(sent('GET /announcements?course=c1')).toHaveLength(2);
});

it('se dirige a una categoría, con un botón, y avisa si ya hay otra ventana', async () => {
  routes['GET /announcements'] = [one];
  render(<Announcements role="COORDINATOR" />);
  const dialog = await open();
  expect(dialog.queryByRole('option', { name: 'Vacía' })).toBeNull();
  await userEvent.selectOptions(dialog.getByLabelText('Para quién'), 'Ciencias');
  expect(dialog.getByLabelText('Quiénes de la categoría')).toBeInTheDocument();
  expect(dialog.queryByText(/Ya hay otro anuncio/)).toBeNull();
  await userEvent.click(dialog.getByLabelText('Mostrarlo en una ventana al entrar'));
  expect(dialog.getByText(/Ya hay otro anuncio con ventana: «Aniversario»/)).toBeInTheDocument();
  await userEvent.selectOptions(dialog.getByLabelText('A dónde lleva'), 'A otra dirección');
  await userEvent.type(dialog.getByLabelText('Dirección'), 'https://a.test/x');
  await userEvent.click(dialog.getByRole('button', { name: 'Publicar anuncio' }));
  expect(sent('POST /announcements')).toMatchObject([
    {
      course_id: null,
      category_id: 'k1',
      audience: 'STUDENTS',
      popup: true,
      goes_to: 'https://a.test/x',
      goes_text: 'Ver más',
    },
  ]);
});

it('si las categorías no se pueden traer, igual se escribe a toda la institución', async () => {
  delete routes['GET /course-categories'];
  render(<Announcements role="COORDINATOR" />);
  const dialog = await open();
  await userEvent.click(dialog.getByRole('button', { name: 'Publicar anuncio' }));
  expect(sent('POST /announcements')).toMatchObject([{ audience: 'ALL', course_id: null }]);
});

it('dice quién falta, por su nombre', async () => {
  routes['GET /announcements'] = [{ ...one, audience: 'STUDENTS', acks: { done: 1, of: 2 } }];
  routes['GET /announcements/n1/missing'] = [
    { id: 'b', name: 'Beto Ruiz', family: false, students: '' },
  ];
  render(<Announcements role="COORDINATOR" />);
  expect(await screen.findByText('1 de 2 confirmaron')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: /Ver quién falta/ }));
  expect(await screen.findByText('Beto Ruiz')).toBeInTheDocument();
  expect(screen.queryByText('Sin alumnos todavía')).toBeNull();
});

it('la ventana dice cuántos hay, y su botón lleva sin confirmar ni tapar a dónde fue', async () => {
  const entering = (id: string, title: string, goes_to: string | null) => ({
    id,
    title,
    body: '![Afiche](imagen:0f0e0d0c-0b0a-4908-8706-050403020100)',
    at: one.at,
    ack: true,
    goes_to,
    goes_text: goes_to && 'Matricularme',
  });
  routes['GET /announcements/entering'] = [
    entering('a', 'Matrícula', '/catalogo'),
    entering('b', 'Feria', null),
  ];
  render(<EntryNotice />);
  const dialog = within(await screen.findByRole('dialog', { name: 'Matrícula' }));
  expect(dialog.getByText('1 de 2')).toBeInTheDocument();
  expect(dialog.getByRole('img', { name: 'Afiche' })).toBeInTheDocument();
  expect(dialog.getByRole('button', { name: 'Enterado' })).toBeInTheDocument();
  await userEvent.click(dialog.getByRole('link', { name: 'Matricularme' }));
  expect(location.pathname).toBe('/catalogo');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(calls.slice(1).map((c) => c.key)).toEqual(['POST /announcements/a/close']);
});

it('una dirección que no es de aquí ni segura no se dibuja', () => {
  for (const to of ['javascript:alert(1)', '//otro.test', '/\\otro.test', 'http://otro.test', 'x'])
    render(<Goes to={to} text="Ir" />);
  expect(screen.queryByRole('link')).toBeNull();
  render(<Goes to="https://otro.test" text="Ir" />);
  expect(screen.getByRole('link')).toHaveAttribute('rel', expect.stringContaining('noopener'));
});

it('con más de los que caben dice cuántos hay y se pasa de página', async () => {
  const many = (from: number) =>
    Array.from({ length: 20 }, (_, i) => ({
      ...one,
      id: `n${String(from + i)}`,
      title: `Aviso ${String(from + i)}`,
    }));
  vi.stubGlobal('fetch', (url: string) => {
    calls.push({ key: url, body: {} });
    const page = Number(new URLSearchParams(url.split('?')[1]).get('page'));
    return Promise.resolve(new Response(JSON.stringify({ data: many(page * 100), total: 55 })));
  });
  render(<Announcements role="STUDENT" />);
  expect(await screen.findByText('55 anuncios')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
  expect(await screen.findByText('Aviso 200')).toBeVisible();
  expect(screen.getByText('Página 2 de 3')).toBeVisible();
});
