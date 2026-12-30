import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { InstitutionPage } from '../InstitutionPage';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const role = (id: string, name: string, base_role: string, more = {}) => ({
  id,
  name,
  base_role,
  system: true,
  locked: false,
  mine: false,
  people: 1,
  permissions: ['courses.edit', 'grades.change'],
  ...more,
});
const permission = (code: string, label: string, group: string, only_administrators = false) => ({
  code,
  label,
  group,
  only_administrators,
});
const page = {
  created: null,
  permissions: [
    permission('courses.edit', 'Crear cursos', 'Cursos'),
    permission('grades.change', 'Calificar', 'Evaluación'),
    permission('people.manage', 'Agregar personas', 'Personas', true),
  ],
  data: [
    role('a', 'Administrador', 'COORDINATOR', {
      locked: true,
      mine: true,
      permissions: ['courses.edit', 'grades.change', 'people.manage'],
    }),
    role('d', 'Docente', 'TEACHER', { people: 3 }),
    role('x', 'Auxiliar', 'TEACHER', { system: false, people: 0, permissions: ['grades.change'] }),
  ],
};

let routes: Record<string, () => Response>;
const calls: { key: string; body: unknown }[] = [];
const sent = (key: string) => calls.find((c) => c.key === key)?.body;

function signedIn(as: string, permissions: string[] | null, path: string) {
  history.replaceState(null, '', path);
  routes = {
    'GET /institution': () =>
      json({ data: { name: 'Colegio Uno', brand_color: '#0b6f5a', level: 'SCHOOL' } }),
    'GET /session': () =>
      json({
        data: {
          id: 'yo',
          first_name: 'Rosa',
          last_name: 'Díaz',
          email: 'r@uno.test',
          role: as,
          min_password: 10,
          role_name: 'Auxiliar',
          permissions,
        },
      }),
    ...routes,
  };
  render(<InstitutionPage />);
}

beforeEach(() => {
  calls.length = 0;
  routes = {};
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
  vi.unstubAllGlobals();
});

it('cambia los permisos de un rol y no deja tocar el de administrador', async () => {
  routes = { 'GET /roles': () => json(page), 'PUT /roles/d': () => json(page) };
  signedIn('COORDINATOR', null, '/roles');
  expect(
    await screen.findByText('Siempre puede todo: así nadie se queda sin entrar.'),
  ).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Cambiar: Administrador' })).toBeNull();
  expect(screen.getByRole('button', { name: '3 personas: Docente' })).toBeVisible();
  expect(screen.getAllByText('Puede todo')[0]).toBeVisible();

  await userEvent.click(screen.getByRole('button', { name: 'Cambiar: Docente' }));
  const dialog = screen.getByRole('dialog', { name: 'Permisos de Docente' });
  // Lo que un docente nunca puede hacer no se ofrece, y el nombre de fábrica no se cambia
  expect(within(dialog).queryByLabelText('Agregar personas')).toBeNull();
  expect(within(dialog).queryByLabelText('Nombre del rol')).toBeNull();
  await userEvent.click(within(dialog).getByLabelText('Crear cursos'));
  await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByText('Permisos guardados.')).toBeVisible();
  expect(sent('PUT /roles/d')).toEqual({ name: 'Docente', permissions: ['grades.change'] });
});

it('crea un rol de administrador con todo marcado, y elimina uno que nadie usa', async () => {
  routes = {
    'GET /roles': () => json(page),
    'POST /roles': () => json(page, 201),
    'DELETE /roles/x': () => json({ ...page, data: page.data.slice(0, 2) }),
  };
  signedIn('COORDINATOR', null, '/roles');
  await userEvent.click(await screen.findByRole('button', { name: 'Crear rol' }));
  await userEvent.type(screen.getByLabelText('Nombre del rol'), 'Secretaría');
  await userEvent.click(screen.getByLabelText(/^Administrador: /));
  await userEvent.click(screen.getByLabelText('Calificar'));
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await screen.findByText('Permisos guardados.');
  expect(sent('POST /roles')).toEqual({
    name: 'Secretaría',
    base_role: 'COORDINATOR',
    permissions: ['courses.edit', 'people.manage'],
  });

  await userEvent.click(screen.getByRole('button', { name: 'Cambiar: Auxiliar' }));
  await userEvent.click(screen.getByRole('button', { name: 'Eliminar rol' }));
  await userEvent.click(
    within(screen.getByRole('dialog', { name: 'Eliminar el rol «Auxiliar»' })).getByRole('button', {
      name: 'Eliminar rol',
    }),
  );
  // Arriba sigue el rol de quien mira
  await vi.waitFor(() =>
    expect(within(screen.getByRole('main')).queryByText('Auxiliar')).toBeNull(),
  );
});

it('un docente con pocos permisos no ve los botones ni las opciones que no le servirían', async () => {
  routes = { 'GET /courses': () => json({ data: [] }) };
  signedIn('TEACHER', ['attendance.take'], '/cursos');
  expect(await screen.findByRole('heading', { name: 'Mis cursos' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Crear curso' })).toBeNull();
  const menu = within(
    screen.getAllByRole('navigation', { name: 'Menú principal' })[0] as HTMLElement,
  );
  expect(menu.queryByText('Por calificar')).toBeNull();
  expect(menu.queryByText('Mis alumnos')).toBeNull();
  expect(menu.getByText('Calendario')).toBeInTheDocument();
});

it('un administrador con límites no llega a los roles aunque escriba la dirección', async () => {
  routes = {
    'GET /people': () => json({ data: [], meta: { total: 0, page: 1, pages: 1 } }),
  };
  signedIn('COORDINATOR', ['people.manage'], '/roles');
  expect(await screen.findByRole('heading', { level: 1, name: /Rosa/ })).toBeVisible();
  expect(location.pathname).toBe('/');
  expect(screen.queryByRole('heading', { name: 'Pendientes' })).toBeNull();
  expect(screen.queryByText('Roles y permisos')).toBeNull();
  expect(screen.queryByText('Sedes')).toBeNull();
  expect(
    calls.some((c) =>
      ['GET /roles', 'GET /panel', 'GET /panel/institution', 'GET /sales/summary'].includes(c.key),
    ),
  ).toBe(false);
});

it('el inicio del administrador cuenta lo que espera respuesta y lleva ahí', async () => {
  const meta = { total: 0, page: 1, pages: 1 };
  routes = {
    'GET /support/desk': () => json({ data: [], waiting: 3, meta }),
    'GET /support/desk/recent': () => json({ data: { waiting: 3, minutes: null, latest: [] } }),
    'GET /complaints': () => json({ data: [], waiting: 1, meta }),
  };
  signedIn('COORDINATOR', ['support.manage'], '/');
  const desk = (await screen.findByText(/consultas esperan respuesta/)).closest('a');
  expect(desk).toHaveTextContent('3 consultas');
  expect(desk).toHaveAttribute('href', expect.stringContaining('/soporte'));
  expect(screen.getByText(/reclamo sin responder/)).toBeInTheDocument();
  expect(screen.queryByText('Alumnos')).toBeNull();
  // El grupo cerrado suma lo que espera dentro, y al abrirlo cada pantalla muestra lo suyo
  const group = await screen.findByRole('button', { name: /Atención.*4 pendientes/ });
  expect(group).toHaveAttribute('aria-expanded', 'false');
  await userEvent.click(group);
  expect(group).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getAllByRole('link', { name: /Consultas.*3 pendientes/ })[0]).toBeVisible();
  // Solo un grupo abierto a la vez
  await userEvent.click(screen.getByRole('button', { name: 'Académico' }));
  expect(group).toHaveAttribute('aria-expanded', 'false');
});

it('la auditoría se lee y se filtra', async () => {
  const asked: string[] = [];
  routes = {
    'GET /audit': () =>
      json({
        data: [
          {
            id: '1',
            at: '2026-12-23T15:00:00Z',
            who: 'Rosa Díaz',
            what: 'publicó el curso «Álgebra»',
            group: 'courses',
            ip: '190.12.0.7',
          },
        ],
        groups: { courses: 'Cursos' },
        meta: { total: 1, page: 1, pages: 1 },
      }),
  };
  const fake = globalThis.fetch;
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    asked.push(url);
    return fake(url, init);
  });
  signedIn('COORDINATOR', null, '/auditoria');
  expect(await screen.findByText(/publicó el curso «Álgebra»/)).toBeVisible();
  expect(screen.getByText('Desde 190.12.0.7')).toBeVisible();
  expect(screen.getByText(/Las entradas y salidas aparecen al elegirlas/)).toBeVisible();
  await userEvent.type(screen.getByLabelText('A quién le pasó'), 'ana');
  await vi.waitFor(() => expect(asked.at(-1)).toContain('about=ana'));
  await userEvent.selectOptions(screen.getByLabelText('Sobre qué'), 'Cursos');
  await vi.waitFor(() => expect(asked.at(-1)).toContain('group=courses'));
});

it('la lista de personas elige sus columnas, se ordena por alta, y la ficha dice qué permite cada rol', async () => {
  const ana = {
    id: '9',
    first_name: 'Ana',
    last_name: 'Paz',
    email: 'ana@uno.test',
    code: null,
    birth_date: null,
    role: 'TEACHER',
    role_id: 'd',
    role_name: 'Docente',
    status: 'ACTIVE',
    needs_authorization: false,
    guardian: null,
    children: [],
    phone: null,
    document_type: null,
    document_number: null,
    last_seen_at: null,
    created_at: '2026-03-05T15:00:00Z',
    own: { f1: 'Norte' },
  };
  localStorage.clear();
  signedIn('COORDINATOR', null, '/usuarios');
  Object.assign(routes, {
    'GET /roles': () => json(page),
    'GET /own-fields/people': () =>
      json({
        data: [{ id: 'f1', name: 'Sede', kind: 'TEXT', choices: [], required: false, seen: false }],
        asks_birth_date: true,
      }),
    'GET /people': () => json({ data: [ana], meta: { total: 1, page: 1, pages: 1 } }),
    'GET /people/9/courses': () => json({ data: [] }),
  });
  const asked: string[] = [];
  const fake = globalThis.fetch;
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    asked.push(url);
    return fake(url, init);
  });
  await userEvent.click(await screen.findByRole('button', { name: 'Ordenar por alta' }));
  await vi.waitFor(() => expect(asked.some((u) => u.includes('sort=since'))).toBe(true));
  expect(screen.queryByText('Norte')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Columnas' }));
  await userEvent.click(screen.getByRole('checkbox', { name: 'Sede' }));
  expect(screen.getByText('Norte')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }));

  await userEvent.click(screen.getByRole('button', { name: 'Ver a Ana Paz' }));
  const card = within(screen.getByRole('dialog'));
  expect(await card.findByText('Puede todo')).toBeInTheDocument();
  await userEvent.selectOptions(card.getByLabelText('Rol'), 'Auxiliar');
  expect(card.getByText('Cursos 0 de 1 · Evaluación 1 de 1')).toBeInTheDocument();
});
