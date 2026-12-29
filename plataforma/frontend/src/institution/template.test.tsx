import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { PLAIN, say, type Template } from '../template';
import type { Institution } from './api';
import { InstitutionPage } from './InstitutionPage';
import { itemFor, menuOf } from './menus';
import { TemplatePage } from './TemplatePage';

const company: Template = {
  words: {
    student: 'colaborador',
    students: 'colaboradores',
    teacher: 'instructor',
    teachers: 'instructores',
    course: 'módulo',
    courses: 'módulos',
  },
  off: ['path', 'rewards', 'grades', 'families', 'timetable', 'sales'],
  home: ['news', 'next'],
  custom: true,
};
const uno: Institution = {
  name: 'Uno',
  brand_color: '#0b6f5a',
  level: 'COMPANY',
  logo: null,
  template: company,
};

let sent: { key: string; body: unknown }[];
let routes: Record<string, unknown>;

beforeEach(() => {
  sent = [];
  routes = {};
  history.replaceState(null, '', '/');
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').split('?')[0] ?? ''}`;
    sent.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : null });
    return key in routes
      ? Promise.resolve(new Response(JSON.stringify({ data: routes[key] })))
      : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('cambia las palabras enteras y respeta la mayúscula', () => {
  expect(say(company, 'Mis cursos')).toBe('Mis módulos');
  expect(say(company, 'Docentes y alumnos, un curso')).toBe(
    'Instructores y colaboradores, un módulo',
  );
  expect(say(company, 'Cursor y recursos')).toBe('Cursor y recursos');
});

it('lo apagado no está en el menú, pero un aviso todavía puede abrirlo', () => {
  const student = { role: 'STUDENT', permissions: null } as const;
  expect(menuOf(student, { ...company, level: 'COMPANY' }).map((i) => i.label)).toEqual([
    'Mi capacitación',
    'Mis módulos',
    'Calendario',
    'Mis certificados',
    'Anuncios',
  ]);
  expect(itemFor(student, '/notas/c1', company).path).toBe('/notas');
  expect(itemFor(student, '/apariencia', company).path).toBe('/');
  expect(menuOf(student)).toHaveLength(6);
  expect(menuOf({ role: 'TEACHER', permissions: null }, company).map((i) => i.path)).not.toContain(
    '/mensajes',
  );
});

it('el alumno ve su inicio en el orden de la institución', async () => {
  routes = {
    'GET /institution': uno,
    'GET /session': { id: 'yo', first_name: 'Ana', last_name: 'D', email: null, role: 'STUDENT' },
    'GET /notices': { unread: 0, items: [] },
    'GET /learn/courses': [],
    'GET /announcements': [
      { id: 'n', title: 'Simulacro de sismo', body: 'x', at: '2026-12-20T10:00:00Z', author: 'L' },
    ],
  };
  render(<InstitutionPage />);
  const next = await screen.findByRole('heading', { name: 'Todavía no estás en ningún módulo' });
  const news = await screen.findByRole('heading', { name: 'Últimos anuncios' });
  expect(news.compareDocumentPosition(next)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(screen.getByRole('link', { name: 'Mis módulos' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Mis notas' })).not.toBeInTheDocument();
  // Lo que no se muestra tampoco se pide
  expect(sent.map((s) => s.key)).not.toContain('GET /timetable');
});

it('el administrador cambia palabras, opciones y orden, y ve cómo queda el menú', async () => {
  const onSaved = vi.fn();
  routes = {
    'GET /institution/welcome': { text: null, photo: null },
    'PUT /institution/template': { ...PLAIN, custom: true },
  };
  render(<TemplatePage institution={{ ...uno, template: PLAIN }} onSaved={onSaved} />);
  expect(screen.queryByRole('button', { name: 'Volver a la de su tipo' })).toBeNull();

  const courses = screen.getByLabelText('Lo que llevan, en plural');
  await userEvent.clear(courses);
  await userEvent.type(courses, 'talleres');
  await userEvent.click(screen.getByRole('checkbox', { name: /^Simulacros/ }));
  const menu = screen.getByRole('heading', { name: 'Así queda su menú' }).parentElement as Element;
  expect(within(menu as HTMLElement).getByText('Mis talleres')).toBeInTheDocument();
  expect(within(menu as HTMLElement).queryByText('Simulacros')).toBeNull();

  await userEvent.click(screen.getByRole('button', { name: 'Subir «Anuncios»' }));
  await userEvent.click(screen.getByRole('checkbox', { name: /^Horario de hoy/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Guardar plantilla' }));

  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(sent.find((s) => s.key === 'PUT /institution/template')?.body).toEqual({
    words: { ...PLAIN.words, courses: 'talleres' },
    off: ['sales', 'training', 'mocks'],
    home: ['next', 'practice', 'news', 'soon'],
  });
  expect(screen.getByText(/^Listo\. Cada persona/)).toBeInTheDocument();
});

it('volver a la de su tipo avisa antes', async () => {
  const onSaved = vi.fn();
  routes = {
    'GET /institution/welcome': { text: null, photo: null },
    'DELETE /institution/template': PLAIN,
  };
  render(<TemplatePage institution={uno} onSaved={onSaved} />);
  await userEvent.click(screen.getByRole('button', { name: 'Volver a la de su tipo' }));
  expect(sent.map((s) => s.key)).toEqual(['GET /institution/welcome']);
  await userEvent.click(screen.getByRole('button', { name: 'Volver' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ template: PLAIN }));
  expect(screen.getByLabelText('Quien aprende')).toHaveValue('alumno');
});

it('cambia de tipo recién al confirmar, y toma la plantilla del nuevo', async () => {
  const onSaved = vi.fn();
  routes = {
    'GET /institution/welcome': { text: 'Hola', photo: null },
    'PUT /institution/appearance': { template: PLAIN },
  };
  render(<TemplatePage institution={uno} onSaved={onSaved} />);
  await userEvent.click(screen.getByRole('button', { name: 'Ver el ingreso' }));
  expect(screen.getByRole('dialog', { name: 'Ver el ingreso' })).toHaveTextContent(
    'Ingresa a tu cuenta',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  // La muestra lleva lo elegido, sin guardar: apagada esa parte, no sale
  await userEvent.click(screen.getByRole('checkbox', { name: 'Anuncios' }));
  await userEvent.click(screen.getByRole('button', { name: /^Ver como/ }));
  expect(screen.getByRole('dialog')).toHaveTextContent('Fracciones');
  expect(screen.getByRole('dialog')).not.toHaveTextContent('Últimos anuncios');
  await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  await userEvent.click(screen.getByRole('button', { name: /^Vende/ }));
  await userEvent.click(screen.getByRole('button', { name: /^Academia/ }));
  expect(sent.map((s) => s.key)).toEqual(['GET /institution/welcome']);
  await userEvent.click(screen.getByRole('button', { name: 'Cambiar' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ level: 'ACADEMY' }));
  expect(sent.at(-1)?.body).toEqual({ brand_color: '#0b6f5a', level: 'ACADEMY' });
  expect(screen.getByLabelText('Quien aprende')).toHaveValue('alumno');
});

const offer = (id: string, title: string, more = {}) => ({
  id,
  title,
  summary: null,
  cover: null,
  sections: [],
  price: '120.00',
  parts: 1,
  enrolled: false,
  order: null,
  ...more,
});
const academy: Template = { ...PLAIN, off: [], home: ['next', 'shop'] };
const student = {
  'GET /session': { id: 'yo', first_name: 'Ana', last_name: 'D', email: null, role: 'STUDENT' },
  'GET /notices': { unread: 0, items: [] },
  'GET /learn/courses': [],
};

it('en una academia el alumno sin cursos llega al catálogo y ve solo lo que no lleva', async () => {
  routes = { ...student, 'GET /institution': { ...uno, level: 'ACADEMY', template: academy } };
  const plain = globalThis.fetch;
  vi.stubGlobal('fetch', (url: string, init: RequestInit) =>
    url.endsWith('/catalog')
      ? Promise.resolve(
          new Response(
            JSON.stringify({
              data: [
                offer('a', 'Álgebra'),
                offer('b', 'Física', { enrolled: true }),
                offer('c', 'Química', { order: { id: 'o', status: 'REVIEW' } }),
              ],
              bundles: [offer('d', 'Ciencias completo', { courses: ['Física'] })],
              plans: [],
              subscription: null,
            }),
          ),
        )
      : plain(url, init),
  );
  render(<InstitutionPage />);
  const title = await screen.findByRole('heading', { name: 'Cursos por descubrir' });
  const block = within(title.parentElement as HTMLElement);
  expect(block.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
    expect.stringContaining('Álgebra'),
    expect.stringContaining('Ciencias completo'),
  ]);
  expect(await screen.findByText('Elige tu primer curso')).toBeInTheDocument();
  for (const link of screen.getAllByRole('link', { name: 'Ver los cursos en venta' }))
    expect(link).toHaveAttribute('href', '/catalogo');
});

it('sin ventas no se ofrece nada, aunque esa parte esté en el inicio', async () => {
  routes = {
    ...student,
    'GET /institution': { ...uno, level: 'ACADEMY', template: { ...academy, off: ['sales'] } },
  };
  render(<InstitutionPage />);
  expect(await screen.findByText(/Cuando te matriculen/)).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Ver los cursos en venta' })).toBeNull();
  expect(sent.map((s) => s.key)).not.toContain('GET /catalog');
});
