import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { PersonPicker } from '../courses/PersonPicker';
import { PLAIN } from '../template';
import type { Me, Person, Places } from './api';
import { InstitutionPage } from './InstitutionPage';
import { SecondRole } from './people/SecondRole';
import { roleFor } from './TwoRoles';

const A = '0190aaaa-0000-7000-8000-00000000000a';
const B = '0190aaaa-0000-7000-8000-00000000000b';
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
let routes: Record<string, () => Response>;
const calls: { key: string; body: unknown }[] = [];
const sent = (key: string) => calls.filter((c) => c.key === key).map((c) => c.body);

const student = { role: 'STUDENT' as const, name: 'Alumno', permissions: null };
const roles = [{ role: 'TEACHER' as const, name: 'Docente', permissions: null }, student];
const eva = (role: Me['role'], over: Partial<Me> = {}): Me => ({
  ...{ id: 'e', first_name: 'Eva', last_name: 'Soto', email: 'e@uno.test', min_password: 10 },
  ...{ role, role_name: role === 'TEACHER' ? 'Docente' : 'Alumno', permissions: null, roles },
  ...over,
});
const places: Places = {
  teaches: [{ id: A, title: 'Álgebra' }],
  studies: [{ id: B, title: 'Biología' }],
};

beforeEach(() => {
  calls.length = 0;
  routes = {};
  localStorage.clear();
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

const open = (path: string, me: Me) => {
  history.replaceState(null, '', path);
  let now = me;
  routes = {
    'GET /institution': () =>
      json({ data: { name: 'Uno', logo: null, brand_color: '#1E3A8A', level: 'SCHOOL' } }),
    'GET /session': () => json({ data: now }),
    'GET /me/places': () => json({ data: places }),
    'PUT /session/role': () => {
      now = eva((calls.at(-1)?.body as { role: Me['role'] }).role);
      return json({ data: now });
    },
    ...routes,
  };
  render(<InstitutionPage />);
};

it('cada dirección se abre con el rol que toca', () => {
  const at = (role: Me['role'], path: string) => roleFor(eva(role), path, places, PLAIN);
  expect(at('TEACHER', `/cursos/${A}`)).toBeNull();
  expect(at('TEACHER', `/cursos/${B}/notas`)).toBe('STUDENT');
  expect(at('STUDENT', `/cursos/${B}`)).toBeNull();
  expect(at('STUDENT', `/cursos/${A}`)).toBe('TEACHER');
  // Un aviso de «por calificar» llega mientras mira como alumna
  expect(at('STUDENT', '/por-calificar')).toBe('TEACHER');
  expect(at('TEACHER', '/por-calificar')).toBeNull();
  expect(at('TEACHER', '/no-existe')).toBeNull();
  // Con un solo rol nada cambia
  const one = { ...eva('STUDENT') };
  delete one.roles;
  expect(roleFor(one, `/cursos/${A}`, places, PLAIN)).toBeNull();
  // Quien administra abre todos sin cambiar
  const boss = eva('COORDINATOR', {
    roles: [{ role: 'COORDINATOR', name: 'Administrador', permissions: null }, student],
  });
  expect(roleFor(boss, `/cursos/${B}`, places, PLAIN)).toBeNull();
});

it('cambia de vista con un toque, y desde sus cursos abre los del otro rol', async () => {
  open('/cursos', eva('TEACHER'));
  const mine = await screen.findByRole('region', { name: 'También estudias' });
  expect(within(mine).getByRole('link', { name: 'Biología' })).toHaveAttribute(
    'href',
    `/cursos/${B}`,
  );
  const views = screen.getAllByRole('group', { name: 'Estás como' })[0] as HTMLElement;
  expect(within(views).getByRole('button', { name: 'Docente' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await userEvent.click(within(views).getByRole('button', { name: 'Alumno' }));
  await vi.waitFor(() => expect(sent('PUT /session/role')).toEqual([{ role: 'STUDENT' }]));
  await vi.waitFor(() => {
    const [now] = screen.getAllByRole('group', { name: 'Estás como' });
    expect(within(now as HTMLElement).getByRole('button', { name: 'Alumno' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
  expect(await screen.findByRole('region', { name: 'También dictas' })).toBeInTheDocument();
});

it('un enlace a un curso que estudia lo abre como alumna, sin pedirlo como docente', async () => {
  open(`/cursos/${B}`, eva('TEACHER'));
  await vi.waitFor(() => expect(sent('PUT /session/role')).toEqual([{ role: 'STUDENT' }]));
  await vi.waitFor(() => expect(sent(`GET /learn/courses/${B}`)).toHaveLength(1));
  expect(sent(`GET /courses/${B}`)).toEqual([]);
});

it('quien tiene un solo rol no ve nada nuevo ni se pregunta por ello', async () => {
  const one = eva('TEACHER');
  delete one.roles;
  open('/cursos', one);
  await screen.findAllByRole('navigation', { name: 'Menú principal' });
  expect(screen.queryByRole('group', { name: 'Estás como' })).toBeNull();
  expect(sent('GET /me/places')).toEqual([]);
});

it('al elegir para enseñar a quien solo estudia, avisa y da el rol ahí mismo', async () => {
  const ana = { id: 'a', first_name: 'Ana', last_name: 'Paz', email: 'a@uno.test', code: null };
  routes = {
    'GET /course-people': () => json({ data: [{ ...ana, needs_role: true }] }),
    'POST /people/a/roles': () => json({ data: {} }),
  };
  const picked = vi.fn();
  render(
    <PersonPicker role="TEACHER" label="Buscar" exclude={[]} action="Agregar" onPick={picked} />,
  );
  await userEvent.type(screen.getByLabelText('Buscar'), 'ana');
  expect(await screen.findByText('Por ahora solo es alumno.')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Agregar: Ana Paz' }));
  expect(picked).not.toHaveBeenCalled();
  expect(screen.getByRole('dialog', { name: 'Darle el rol de docente' })).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Dar el rol y agregar' }));
  await vi.waitFor(() => expect(picked).toHaveBeenCalledOnce());
  expect(sent('POST /people/a/roles')).toEqual([{ role: 'TEACHER' }]);
});

it('en su ficha se le da el segundo rol, con la fecha solo si hace falta, y se le quita', async () => {
  const person = {
    ...{ id: 'p', first_name: 'Iván', last_name: 'Ríos', role: 'TEACHER', role_id: 'd' },
    ...{ role_name: 'Docente', roles: [{ id: 'd', name: 'Docente', role: 'TEACHER' }] },
  } as unknown as Person;
  const both = {
    ...person,
    roles: [{ id: 's', name: 'Alumno', role: 'STUDENT' }, ...(person.roles ?? [])],
  };
  let known = false;
  routes = {
    'POST /people/p/roles': () =>
      known
        ? json({ data: both })
        : json({ message: 'x', errors: { birth_date: ['Escribe su fecha de nacimiento.'] } }, 422),
    'DELETE /people/p/roles/TEACHER': () => json({ data: person }),
  };
  const changed = vi.fn();
  const view = render(<SecondRole person={person} onChanged={changed} />);
  expect(screen.queryByLabelText('Fecha de nacimiento')).toBeNull();
  const give = { name: 'Darle también el rol de alumno' };
  await userEvent.click(screen.getByRole('button', give));
  known = true;
  await userEvent.type(await screen.findByLabelText('Fecha de nacimiento'), '1990-05-04');
  await userEvent.click(screen.getByRole('button', give));
  await vi.waitFor(() =>
    expect(changed).toHaveBeenCalledWith(both, 'Listo. Ahora también tiene el rol «Alumno».'),
  );
  expect(sent('POST /people/p/roles').at(-1)).toEqual({
    role: 'STUDENT',
    birth_date: '1990-05-04',
  });

  view.rerender(<SecondRole person={both as Person} onChanged={changed} />);
  await userEvent.click(screen.getByRole('button', { name: 'Quitarle el rol «Docente»' }));
  const ask = within(screen.getByRole('dialog', { name: 'Quitar a Iván el rol «Docente»' }));
  expect(ask.getByText(/Deja de dictar todos sus cursos/)).toBeVisible();
  await userEvent.click(ask.getByRole('button', { name: 'Quitarle el rol «Docente»' }));
  await vi.waitFor(() => expect(sent('DELETE /people/p/roles/TEACHER')).toHaveLength(1));
});
