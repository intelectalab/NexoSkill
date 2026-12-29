import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { PlatformApp } from './PlatformApp';
import { suggestSlug } from './slug';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const admin = {
  data: {
    id: 'rosa',
    name: 'Rosa',
    email: 'rosa@nexoskill.test',
    permissions: ['institutions.view', 'institutions.edit', 'site', 'leads', 'team'],
  },
};
const school = {
  id: '1',
  name: 'Colegio Uno',
  slug: 'uno',
  url: 'https://uno.nexoskill.test',
  status: 'ACTIVE',
  listed: true,
  brand_color: '#0b6f5a',
  contact_email: null,
  contact_phone: null,
  plans: [],
  questions: [],
  quotes: [],
  plan_questions: [],
  form: false,
  posts: [],
};
const list = (...data: unknown[]) =>
  json({ data, meta: { total: data.length, page: 1, pages: 1 } });

let routes: Record<string, () => Response>;
const calls: { key: string; body: unknown }[] = [];

beforeEach(() => {
  calls.length = 0;
  history.replaceState(null, '', '/instituciones');
  // jsdom no implementa <dialog>
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace(/^\/api\/v1(\/platform)?/, '').split('?')[0] ?? ''}`;
    calls.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : null });
    const route = routes[key];
    return route ? Promise.resolve(route()) : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each([
  ['Colegio San Martín', 'colegio-san-martin'],
  ['  I.E. N.º 2030 — Ñaña ', 'i-e-n-2030-nana'],
  ['¡!', ''],
])('propone una dirección para «%s»', (name, slug) => {
  expect(suggestSlug(name)).toBe(slug);
});

it('ingresa en dos pasos y muestra las instituciones', async () => {
  routes = {
    'GET /session': () => json({ data: null }),
    'POST /session': () => json({ data: { setup: null } }),
    'POST /session/code': () => json(admin),
    'GET /institutions': () => list(school),
  };
  render(<PlatformApp />);
  await userEvent.type(await screen.findByLabelText('Correo'), 'rosa@nexoskill.test');
  await userEvent.type(screen.getByLabelText('Contraseña'), 'una-clave');
  await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));

  const code = await screen.findByLabelText('Código');
  expect(screen.getByRole('button', { name: 'Ingresar' })).toBeDisabled();
  await userEvent.type(code, '12a3456');
  await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));

  expect(await screen.findByText('Colegio Uno')).toBeInTheDocument();
  expect(calls.find((c) => c.key === 'POST /session/code')?.body).toEqual({ code: '123456' });
});

it('muestra junto al campo lo que hay que corregir y conserva lo escrito', async () => {
  routes = {
    'GET /session': () => json(admin),
    'GET /institutions': () => list(),
    'POST /institutions': () =>
      json({ message: 'x', errors: { slug: ['Esa dirección está reservada. Elige otra.'] } }, 422),
  };
  render(<PlatformApp />);
  expect(await screen.findByText(/Todavía no hay instituciones/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Nueva institución' }));

  const dialog = within(screen.getByRole('dialog'));
  await userEvent.type(dialog.getByLabelText('Nombre'), 'Admin');
  expect(dialog.getByLabelText('Dirección')).toHaveValue('admin');
  await userEvent.click(dialog.getByRole('button', { name: 'Crear institución' }));

  expect(await dialog.findByText(/está reservada/)).toBeInTheDocument();
  expect(dialog.getByLabelText('Dirección')).toHaveAttribute('aria-invalid', 'true');
  expect(dialog.getByLabelText('Nombre')).toHaveValue('Admin');
});

it('suspende con un motivo y actualiza la lista', async () => {
  let status = 'ACTIVE';
  routes = {
    'GET /session': () => json(admin),
    'GET /institutions': () => list({ ...school, status }),
    'POST /institutions/1/suspend': () => {
      status = 'SUSPENDED';
      return json({ data: school });
    },
  };
  render(<PlatformApp />);
  await userEvent.click(await screen.findByRole('button', { name: 'Suspender Colegio Uno' }));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.type(dialog.getByLabelText('Motivo'), 'No renovó');
  await userEvent.click(dialog.getByRole('button', { name: 'Suspender' }));

  expect(await screen.findByText('Suspendida')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(calls.find((c) => c.key.endsWith('/suspend'))?.body).toEqual({ reason: 'No renovó' });
});

it('quita el teléfono perdido del único administrador', async () => {
  routes = {
    'GET /session': () => json(admin),
    'GET /institutions': () => list(school),
    'POST /institutions/1/administrators/phone': () => new Response(null, { status: 204 }),
  };
  render(<PlatformApp />);
  await userEvent.click(
    await screen.findByRole('button', { name: 'Teléfono perdido en Colegio Uno' }),
  );
  await userEvent.type(screen.getByLabelText('Correo del administrador'), 'rosa@uno.test{Enter}');

  expect(await screen.findByText('Listo. Enviamos el enlace a rosa@uno.test.')).toBeInTheDocument();
  expect(calls.find((c) => c.key.endsWith('/phone'))?.body).toEqual({ email: 'rosa@uno.test' });
});

it('si la sesión venció, vuelve al ingreso', async () => {
  routes = {
    'GET /session': () => json(admin),
    'GET /institutions': () => json({ code: 'UNAUTHENTICATED', message: 'x' }, 401),
  };
  render(<PlatformApp />);
  await waitFor(() => {
    expect(screen.getByRole('heading', { name: 'Administración general' })).toBeInTheDocument();
  });
});

it('el administrador general cambia la portada y ve cómo queda', async () => {
  const landing = {
    title: 'Antes',
    subtitle: null,
    first_button: 'Pedir',
    second_button: 'Ver',
    notice: null,
    video_url: null,
    whatsapp: null,
    hidden: [],
    ready: [],
    images: {},
    kinds: 58,
    contact_email: null,
    contact_phone: null,
    plans: [],
    offered: [],
    questions: [],
    quotes: [],
    plan_questions: [],
    form: false,
    posts: [],
    institutions: [],
  };
  routes = {
    'GET /session': () => json(admin),
    'GET /institutions': () => list(school),
    'GET /landing': () => json({ data: landing }),
    'PUT /landing': () => json({ data: { ...landing, title: 'Después' } }),
    'POST /landing/images/school': () =>
      json({ data: { ...landing, images: { school: { url: '/foto', alt: '', x: 50, y: 50 } } } }),
    'PUT /landing/images/school': () => json({ data: landing }),
  };
  render(<PlatformApp />);
  await userEvent.click(await screen.findByRole('button', { name: 'Sitio web' }));
  await userEvent.click(screen.getByRole('link', { name: 'Portada' }));

  const title = await screen.findByLabelText('Título');
  await userEvent.clear(title);
  await userEvent.type(title, 'Después');
  expect(within(screen.getByTestId('preview')).getByText('Después')).toBeInTheDocument();
  const preview = within(screen.getByTestId('preview'));
  expect(preview.queryByText('SCORM 1.2 y 2004')).toBeNull();
  await userEvent.click(screen.getByRole('checkbox', { name: 'Paquetes SCORM' }));
  expect(preview.getByText('SCORM 1.2 y 2004')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('checkbox', { name: 'Actividad para probar' }));
  expect(preview.queryByText('Prueba una actividad como alumno')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Guardar y publicar' }));

  expect(await screen.findByText('Listo, ya se ve en la portada.')).toBeInTheDocument();
  expect(calls.at(-1)).toMatchObject({
    key: 'PUT /landing',
    body: { title: 'Después', ready: ['scorm'], hidden: ['try'] },
  });

  const photo = within(screen.getByRole('region', { name: 'Colegios' }));
  await userEvent.upload(
    photo.getByLabelText(/poner una imagen/),
    new File(['x'], 'aula.png', { type: 'image/png' }),
  );
  const again = within(screen.getByRole('region', { name: 'Colegios' }));
  await userEvent.type(await again.findByLabelText('Qué se ve en la foto'), 'Un aula');
  await userEvent.click(again.getByRole('button', { name: 'Guardar datos de la imagen' }));
  expect(calls.at(-1)).toMatchObject({
    key: 'PUT /landing/images/school',
    body: { alt: 'Un aula', x: 50, y: 50 },
  });
  await userEvent.click(screen.getByRole('button', { name: 'Clientes y ventas' }));
  await userEvent.click(screen.getByRole('link', { name: 'Instituciones' }));
  expect(await screen.findByText('Colegio Uno')).toBeInTheDocument();
});

const people = (more = {}) => ({
  people: [
    {
      id: 'rosa',
      name: 'Rosa',
      email: 'rosa@nexoskill.test',
      active: true,
      secure: true,
      invited: false,
      role_ids: ['o'],
    },
  ],
  roles: [
    { id: 'o', name: 'Dueño', owner: true, permissions: [] },
    { id: 's', name: 'Soporte', owner: false, permissions: ['support'] },
  ],
  permissions: { support: 'Atender los tickets', leads: 'Ver el CRM' },
  ...more,
});

it('invita a alguien al equipo y crea un rol sin dar lo que no tiene', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /session': () => json(admin),
    'GET /team': () => json({ data: people() }),
    'POST /team': () => json({ data: people() }, 201),
    'POST /team/roles': () => json({ data: people() }),
  };
  history.replaceState(null, '', '/equipo');
  render(<PlatformApp />);
  await user.click(await screen.findByRole('button', { name: 'Invitar' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Invitar' }));
  await user.type(dialog.getByLabelText('Nombre'), 'Nora Paz');
  await user.type(dialog.getByLabelText('Correo'), 'nora@nexoskill.test');
  await user.click(dialog.getByRole('checkbox', { name: 'Soporte' }));
  await user.click(dialog.getByRole('button', { name: 'Enviar invitación' }));
  expect(await screen.findByText('Enviamos el enlace a nora@nexoskill.test.')).toBeTruthy();
  expect(calls.find((c) => c.key === 'POST /team')?.body).toEqual({
    name: 'Nora Paz',
    email: 'nora@nexoskill.test',
    role_ids: ['s'],
  });

  await user.click(screen.getByRole('button', { name: 'Nuevo rol' }));
  await user.type(screen.getByLabelText('Nombre del rol'), 'Comercial');
  expect(
    screen.getByRole<HTMLInputElement>('checkbox', { name: 'Atender los tickets' }).disabled,
  ).toBe(true);
  await user.click(screen.getByRole('checkbox', { name: 'Ver el CRM' }));
  await user.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() =>
    expect(calls.find((c) => c.key === 'POST /team/roles')?.body).toEqual({
      name: 'Comercial',
      permissions: ['leads'],
    }),
  );
});

it('con el enlace de la invitación se elige la contraseña', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /session': () => json({ data: null }),
    'POST /team/accept': () => new Response(null, { status: 204 }),
  };
  history.replaceState(null, '', '/activar#el-codigo');
  render(<PlatformApp />);
  await user.type(await screen.findByLabelText('Contraseña'), 'una-clave-bien-larga');
  await user.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
  expect(await screen.findByText('Tu contraseña quedó guardada')).toBeTruthy();
  expect(calls.at(-1)?.body).toEqual({ token: 'el-codigo', password: 'una-clave-bien-larga' });
});
