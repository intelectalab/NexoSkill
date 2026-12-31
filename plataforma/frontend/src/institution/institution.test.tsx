import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { InstitutionPage } from './InstitutionPage';
import { keysCsv } from './people/keysFile';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const school = () =>
  json({ data: { name: 'Colegio Uno', brand_color: '#0b6f5a', level: 'KINDER' } });
const me = (role: string) => ({
  data: {
    id: 'yo',
    first_name: 'Rosa',
    last_name: 'Díaz',
    email: 'rosa@uno.test',
    role,
    min_password: 10,
  },
});
const luis = {
  id: '1',
  first_name: 'Luis',
  last_name: 'Rojas',
  email: null,
  code: 'A-10',
  birth_date: '2016-01-01',
  role_name: 'Alumno',
  phone: null,
  document_type: null,
  document_number: null,
  last_seen_at: null,
  created_at: '2026-01-01T00:00:00Z',
  own: {},
  role: 'STUDENT',
  status: 'INVITED',
  needs_authorization: true,
  guardian: null,
  children: [],
};
const page = (...data: unknown[]) =>
  json({ data, meta: { total: data.length, page: 1, pages: 1 } });

/** En un jardín la puerta es la de los niños: las demás personas entran por aquí. */
const toForm = async () =>
  userEvent.click(await screen.findByRole('button', { name: 'Soy familia o maestra' }));

let routes: Record<string, () => Response>;
const calls: { key: string; body: unknown }[] = [];
const sent = (key: string) => calls.find((c) => c.key === key)?.body;

beforeEach(() => {
  Element.prototype.scrollIntoView = () => undefined;
  calls.length = 0;
  history.replaceState(null, '', '/');
  // jsdom no implementa <dialog>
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

it('un alumno ingresa con su código', async () => {
  routes = {
    'GET /institution': school,
    'GET /session': () => json({ data: null }),
    'POST /session': () => json(me('STUDENT')),
  };
  render(<InstitutionPage />);
  await toForm();
  await userEvent.type(await screen.findByLabelText('Correo o código'), 'A-10');
  await userEvent.type(screen.getByLabelText('Contraseña'), 'secreta{Enter}');

  expect(await screen.findByText(/^Buen[ao]s .*, Rosa$/)).toBeInTheDocument();
  expect(screen.queryByText('Personas')).not.toBeInTheDocument();
  expect(document.documentElement.dataset.level).toBe('KINDER');
  expect(sent('POST /session')).toEqual({ identifier: 'A-10', password: 'secreta' });
});

it('un administrador vincula su teléfono y entra con el código', async () => {
  routes = {
    'GET /institution': school,
    'GET /session': () => json({ data: null }),
    'POST /session': () =>
      json({ data: { second_step: true, setup: { secret: 'ABCD', qr: '<svg/>' } } }),
    'POST /session/code': () =>
      json({ message: 'x', errors: { code: ['El código no es correcto.'] } }, 422),
  };
  render(<InstitutionPage />);
  await toForm();
  await userEvent.type(await screen.findByLabelText('Correo o código'), 'rosa@uno.test');
  await userEvent.type(screen.getByLabelText('Contraseña'), 'secreta{Enter}');
  expect(await screen.findByRole('heading', { name: 'Protege tu cuenta' })).toBeInTheDocument();
  expect(screen.getByAltText(/Código QR/)).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText('Código'), '12a3456{Enter}');
  expect(await screen.findByText('El código no es correcto.')).toBeInTheDocument();
  expect(sent('POST /session/code')).toEqual({ code: '123456' });

  routes['POST /session/code'] = () =>
    json({ code: 'LOGIN_EXPIRED', message: 'Pasó mucho tiempo.' }, 409);
  await userEvent.type(screen.getByLabelText('Código'), '654321{Enter}');
  expect(await screen.findByText('Pasó mucho tiempo.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Volver al ingreso' }));
  expect(screen.getByLabelText('Correo o código')).toBeInTheDocument();
});

it('con una clave temporal elige su contraseña antes de entrar', async () => {
  routes = {
    'GET /institution': school,
    'GET /session': () => json({ data: null }),
    'POST /session': () =>
      json({ data: { choose_password: true, first_name: 'Luis', min_password: 8 } }),
    'POST /password': () => json(me('STUDENT')),
  };
  render(<InstitutionPage />);
  await toForm();
  await userEvent.type(await screen.findByLabelText('Correo o código'), 'A-10');
  await userEvent.type(screen.getByLabelText('Contraseña'), 'ABCD-EFGH{Enter}');
  await userEvent.type(await screen.findByLabelText('Contraseña nueva'), 'mi-clave{Enter}');

  expect(await screen.findByText(/^Buen[ao]s .*, Rosa$/)).toBeInTheDocument();
  expect(sent('POST /password')).toEqual({ password: 'mi-clave' });
});

it('el enlace del correo abre su formulario y desaparece de la dirección', async () => {
  history.replaceState(null, '', '/activar#abc123');
  routes = {
    'GET /institution': school,
    'POST /password/link': () => json({ data: { first_name: 'Luis', min_password: 8 } }),
    'POST /password': () => json(me('TEACHER')),
  };
  render(<InstitutionPage />);
  expect(await screen.findByRole('heading', { name: 'Hola, Luis' })).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText('Contraseña nueva'), 'mi-clave-nueva{Enter}');

  await screen.findByRole('heading', { name: 'Por hacer hoy' });
  expect(sent('POST /password')).toEqual({ password: 'mi-clave-nueva', link: 'abc123' });
  expect(location.pathname + location.hash).toBe('/');
});

it('un enlace vencido lo dice y permite volver', async () => {
  history.replaceState(null, '', '/restablecer#viejo');
  routes = {
    'GET /institution': school,
    'POST /password/link': () =>
      json({ code: 'ACCESS_EXPIRED', message: 'Este enlace ya se usó o venció.' }, 410),
  };
  render(<InstitutionPage />);
  expect(await screen.findByText('Este enlace ya se usó o venció.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Volver al ingreso' }));
  expect(screen.getByLabelText('Correo o código')).toBeInTheDocument();
});

it('el administrador agrega a un alumno sin correo y ve su clave', async () => {
  history.replaceState(null, '', '/alumnos');
  routes = {
    'GET /institution': school,
    'GET /session': () => json(me('COORDINATOR')),
    'GET /people': () => page(),
    'POST /people': () =>
      json({ data: { ...luis, needs_authorization: false }, key: 'ABCD-EFGH' }, 201),
  };
  render(<InstitutionPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Nuevo alumno' }));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.type(dialog.getByLabelText('Nombres'), 'Luis');
  await userEvent.click(dialog.getByRole('button', { name: 'Agregar' }));

  expect(await screen.findByText('ABCD-EFGH')).toBeInTheDocument();
  expect(sent('POST /people')).toMatchObject({ role: 'STUDENT', first_name: 'Luis' });
});

it('registra la autorización de un menor y entonces permite darle acceso', async () => {
  history.replaceState(null, '', '/alumnos');
  routes = {
    'GET /institution': school,
    'GET /session': () => json(me('COORDINATOR')),
    'GET /people': () => page(luis),
    'PUT /people/1/authorization': () =>
      json({
        data: {
          ...luis,
          needs_authorization: false,
          guardian: { name: 'Rosa Rojas', relationship: 'MADRE', document: '40123456' },
        },
      }),
  };
  render(<InstitutionPage />);
  expect(await screen.findByText('Falta autorización')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Ver a Luis Rojas' }));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.queryByRole('button', { name: 'Dar una clave nueva' })).not.toBeInTheDocument();

  await userEvent.type(dialog.getByLabelText('Nombre del apoderado'), 'Rosa Rojas');
  await userEvent.selectOptions(dialog.getByLabelText('Parentesco'), 'MADRE');
  await userEvent.type(dialog.getByLabelText('Documento'), '40123456');
  await userEvent.click(dialog.getByRole('checkbox'));
  await userEvent.click(dialog.getByRole('button', { name: 'Registrar autorización' }));

  expect(await dialog.findByText(/Firmada por Rosa Rojas/)).toBeInTheDocument();
  expect(dialog.getByRole('button', { name: 'Dar una clave nueva' })).toBeInTheDocument();
  expect(sent('PUT /people/1/authorization')).toMatchObject({ signed: true });
});

it('la carga de una lista muestra cuántos entraron y qué corregir', async () => {
  history.replaceState(null, '', '/alumnos');
  routes = {
    'GET /institution': school,
    'GET /session': () => json(me('COORDINATOR')),
    'GET /people': () => page(),
    'POST /people/import': () =>
      json({
        data: {
          created: 2,
          known: 1,
          sections: [{ name: '4.º A', added: 3, created: true }],
          courses: [{ title: 'Matemática', added: 0 }],
          errors: [{ row: 4, name: 'Eva Luna', message: 'El correo no es válido.' }],
          keys: [{ name: 'Rojas, Luis', code: 'A-10', key: 'ABCD-EFGH' }],
        },
      }),
  };
  render(<InstitutionPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Cargar lista' }));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.upload(dialog.getByLabelText('Archivo de Excel o CSV'), new File(['x'], 'l.csv'));
  await userEvent.click(dialog.getByRole('checkbox'));
  await userEvent.click(dialog.getByRole('button', { name: 'Cargar' }));

  expect(
    await dialog.findByText('Se agregaron 2 alumnos. 1 alumno ya tenía cuenta.'),
  ).toBeInTheDocument();
  expect(dialog.getByText('Sección 4.º A (nueva)').parentElement).toHaveTextContent('entraron 3');
  expect(dialog.getByText('Curso Matemática').parentElement).toHaveTextContent('ya estaban todos');
  expect(dialog.getByText(/Fila 4 · Eva Luna/)).toBeInTheDocument();
  expect(dialog.getByRole('button', { name: 'Descargar claves' })).toBeInTheDocument();
  expect((sent('POST /people/import') as FormData).get('signed')).toBe('1');
});

it('cada rol ve su menú, en el orden del alcance, y una dirección ajena lleva al inicio', async () => {
  history.replaceState(null, '', '/apariencia');
  routes = { 'GET /institution': school, 'GET /session': () => json(me('STUDENT')) };
  render(<InstitutionPage />);
  const nav = await screen.findAllByRole('navigation', { name: 'Menú principal' });
  const labels = within(nav[0] as HTMLElement)
    .getAllByRole('link')
    .map((a) => a.textContent);

  expect(labels).toEqual(['Inicio', 'Mis cursos', 'Calendario', 'Anuncios']);
  await waitFor(() => expect(location.pathname).toBe('/'));
  await userEvent.click(within(nav[0] as HTMLElement).getByRole('link', { name: 'Calendario' }));
  expect(location.pathname).toBe('/calendario');
  expect(screen.getByRole('heading', { level: 1, name: /Calendario|de 20/ })).toBeInTheDocument();
  expect(within(nav[0] as HTMLElement).getByRole('link', { name: 'Calendario' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

it('al tocar una parte de la muestra salen solo sus opciones, y se puede deshacer', async () => {
  history.replaceState(null, '', '/apariencia');
  routes = { 'GET /institution': school, 'GET /session': () => json(me('COORDINATOR')) };
  const { container } = render(<InstitutionPage />);
  await screen.findByRole('button', { name: 'Guardar marca' });
  await userEvent.click(container.querySelector('.touch [data-part="frame"]') as HTMLElement);
  const menu = within(screen.getByRole('region', { name: 'Estás cambiando: Menú' }));
  await userEvent.clear(menu.getByLabelText('Código de Barra'));
  await userEvent.type(menu.getByLabelText('Código de Barra'), '#112233');
  expect(menu.queryByLabelText('Código de Botones')).toBeNull();
  // Con el teclado, lo mismo desde los botones; el ingreso cambia de vista
  await userEvent.click(screen.getByRole('button', { name: 'Ingreso', pressed: false }));
  const door = within(screen.getByRole('region', { name: 'Estás cambiando: Ingreso' }));
  await userEvent.click(door.getByRole('radio', { name: 'A la derecha' }));
  expect(container.querySelector('.touch [data-part="door"]')).not.toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }));
  expect(door.getByRole('radio', { name: 'A la izquierda' })).toBeChecked();
});

it('el administrador arma su marca, y se aplica sin recargar recién al guardar', async () => {
  history.replaceState(null, '', '/apariencia');
  routes = {
    'GET /institution': school,
    'GET /session': () => json(me('COORDINATOR')),
    'PUT /institution/appearance': () => json({ data: {} }),
  };
  render(<InstitutionPage />);
  const code = await screen.findByLabelText('Código de Botones');
  // Quien administra un kinder no trabaja con letras de kinder
  expect(document.documentElement.dataset.level).toBe('SCHOOL');
  expect(screen.getByRole('button', { name: 'Guardar marca' })).toBeDisabled();
  await userEvent.clear(code);
  await userEvent.type(code, '#ffd400');
  expect(screen.getByText('Ajustamos un color para que se lea bien')).toBeInTheDocument();

  await userEvent.type(
    screen.getByLabelText(/Pega los colores/),
    '#b0124a, #3b1239, #f6b91e font-family: Lora',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Aplicar estos estilos' }));
  expect(code).toHaveValue('#b0124a');
  expect(screen.getByText(/se leen bien/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('radio', { name: 'Rectos' }));
  // Hasta guardar, solo cambia la muestra
  expect(document.documentElement.style.getPropertyValue('--color-brand')).not.toContain('#b0124a');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar marca' }));

  expect(await screen.findByText(/verán el cambio/)).toBeInTheDocument();
  expect(sent('PUT /institution/appearance')).toEqual({
    brand_color: '#b0124a',
    style: 'COVER',
    look: {
      frame: '#3b1239',
      accent: '#f6b91e',
      font: 'Lora',
      corners: 'SQUARE',
      edition: null,
      areas: null,
    },
  });
  expect(document.documentElement.style.getPropertyValue('--font-sans')).toContain('Lora');
  expect(document.documentElement.style.getPropertyValue('--color-frame')).toBe('#3b1239');
  expect(document.documentElement.style.getPropertyValue('--color-brand')).toContain('#b0124a');
});

it('elige el aspecto por su público, y aparte si da cursos para otras edades', async () => {
  history.replaceState(null, '', '/apariencia');
  routes = {
    'GET /institution': () =>
      json({ data: { name: 'Uno', brand_color: '#0b6f5a', level: 'SCHOOL', logo: null } }),
    'GET /session': () => json(me('COORDINATOR')),
    'PUT /institution/appearance': () => json({ data: {} }),
  };
  render(<InstitutionPage />);
  const looks = within(await screen.findByRole('group', { name: 'Aspecto' }));
  expect(looks.getAllByRole('radio')).toHaveLength(6);
  // En el menú, el nombre entero queda al pasar por encima, y dentro de un grupo no hay dibujos
  const here = screen.getAllByRole('link', { name: 'Logo y colores', current: 'page' })[0];
  expect(here).toHaveAttribute('title', 'Logo y colores');
  expect(here?.querySelector('svg')).toBeNull();
  const ages = screen.getByRole('checkbox', { name: 'También damos cursos para otras edades' });
  expect(ages).not.toBeChecked();
  await userEvent.click(ages);
  expect(await screen.findByText('Guardado.')).toBeInTheDocument();
  expect(sent('PUT /institution/appearance')).toMatchObject({ other_ages: true });
  expect(ages).toBeChecked();

  await userEvent.click(looks.getByRole('radio', { name: /^Centro de formación/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Guardar marca' }));
  expect(await screen.findByText(/verán el cambio/)).toBeInTheDocument();
  expect(document.documentElement.dataset.level).toBe('CENTER');
});

it('la entrada muestra el mensaje de la institución o, sin él, el de su nivel', async () => {
  const entrance = (login_title: string | null) => () =>
    json({
      data: {
        name: 'Colegio Uno',
        brand_color: '#0b6f5a',
        level: 'SCHOOL',
        logo: null,
        login_title,
      },
    });
  routes = { 'GET /institution': entrance(null), 'GET /session': () => json({ data: null }) };
  render(<InstitutionPage />);
  expect(await screen.findByText('Tus clases te esperan')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Mostrar contraseña' }));
  expect(screen.getByLabelText('Contraseña')).toHaveAttribute('type', 'text');
  cleanup();

  routes['GET /institution'] = entrance('Bienvenidos al 2027');
  render(<InstitutionPage />);
  expect(await screen.findByText('Bienvenidos al 2027')).toBeInTheDocument();
});

it('el administrador escribe el mensaje de la entrada', async () => {
  history.replaceState(null, '', '/plantilla');
  routes = {
    'GET /institution': school,
    'GET /session': () => json(me('COORDINATOR')),
    'GET /institution/welcome': () => json({ data: { text: null, photo: null } }),
    'PUT /institution/entrance': () => json({ data: { login_title: 'Hola', login_text: null } }),
  };
  render(<InstitutionPage />);
  await userEvent.type(await screen.findByLabelText('Mensaje de bienvenida (opcional)'), 'Hola');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar entrada' }));
  expect(await screen.findByText(/Ya se ve en la entrada/)).toBeInTheDocument();
  expect(sent('PUT /institution/entrance')).toEqual({ login_title: 'Hola', login_text: '' });
});

it('el archivo de claves no ejecuta fórmulas al abrirse en Excel', () => {
  const csv = keysCsv([{ name: '=HYPERLINK("x")', code: 'A-10', key: 'ABCD-EFGH' }]);
  expect(csv).toContain(`"'=HYPERLINK(""x"")";"A-10";"ABCD-EFGH"`);
});

it('la cuenta de IA se abre por su dirección, sin volver a «Conexiones»', async () => {
  history.replaceState(null, '', '/integraciones/ia');
  routes = {
    'GET /institution': school,
    'GET /session': () => json(me('COORDINATOR')),
    'GET /institution/ai-key': () =>
      json({
        data: null,
        open: false,
        providers: [{ id: 'anthropic', name: 'Anthropic', begins: 'sk-ant-', pdf: true }],
        default: 'anthropic',
      }),
  };
  render(<InstitutionPage />);
  expect(await screen.findByRole('link', { name: /Conexiones/, current: false })).toBeVisible();
  await screen.findAllByRole('heading', { level: 1 });
  expect(location.pathname).toBe('/integraciones/ia');
});

it('los límites de la IA se abren por su dirección, y al docente avisado le salen solo sus avisos', async () => {
  history.replaceState(null, '', '/creditos-ia/limites');
  routes = {
    'GET /institution': () =>
      json({ data: { name: 'Colegio Uno', brand_color: '#0b6f5a', level: 'SCHOOL', ai: true } }),
    'GET /session': () => json(me('TEACHER')),
    'GET /ai/alerts': () => json({ data: [] }),
  };
  render(<InstitutionPage />);
  expect(await screen.findByText('No hay avisos.')).toBeInTheDocument();
  expect(location.pathname).toBe('/creditos-ia/limites');
});

it('la cuenta es una pantalla con su dirección, y ahí se cambia la contraseña', async () => {
  history.replaceState(null, '', '/calendario');
  routes = {
    'GET /institution': school,
    'GET /session': () => json(me('TEACHER')),
    'GET /me/notices': () => json({ data: { email: true, quiet: false } }),
    'PUT /me/password': () => json(me('TEACHER')),
  };
  render(<InstitutionPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Mi cuenta' }));
  expect(screen.getByRole('menuitem', { name: 'Cerrar sesión' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('menuitem', { name: 'Ver perfil' }));
  expect(location.pathname).toBe('/perfil');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Mi cuenta' })).toBeInTheDocument();
  expect(screen.getByLabelText('Correo')).toHaveValue('rosa@uno.test');
  expect(screen.getByLabelText('Correo')).toHaveAttribute('readonly');

  await userEvent.click(screen.getByRole('button', { name: 'Avisos por correo' }));
  expect(location.pathname).toBe('/perfil/avisos');
  await userEvent.click(screen.getByRole('button', { name: 'Seguridad' }));
  await userEvent.type(screen.getByLabelText('Contraseña actual'), 'la-de-antes');
  await userEvent.type(screen.getByLabelText('Contraseña nueva'), 'otra-mas-larga');
  await userEvent.click(screen.getByRole('button', { name: 'Cambiar' }));
  expect(await screen.findByText(/Tu contraseña cambió/)).toBeInTheDocument();
  expect(sent('PUT /me/password')).toEqual({ current: 'la-de-antes', password: 'otra-mas-larga' });
  expect(screen.getByLabelText('Contraseña actual')).toHaveValue('');
});

it('un invitado no ve contraseña ni avisos en su cuenta', async () => {
  history.replaceState(null, '', '/perfil/seguridad');
  routes = {
    'GET /institution': school,
    'GET /session': () =>
      json({ data: { ...me('STUDENT').data, last_name: '', email: null, guest: true } }),
  };
  render(<InstitutionPage />);
  expect(await screen.findByRole('heading', { level: 1, name: 'Mi cuenta' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Seguridad' })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Contraseña actual')).not.toBeInTheDocument();
  expect(
    within(screen.getByRole('main')).getByRole('button', { name: 'Cerrar sesión' }),
  ).toBeInTheDocument();
});

it('cerrar sesión está al pie del menú, sin abrir la cuenta', async () => {
  history.replaceState(null, '', '/calendario');
  routes = {
    'GET /institution': school,
    'GET /session': () => json(me('TEACHER')),
    'DELETE /session': () => new Response(null, { status: 204 }),
  };
  render(<InstitutionPage />);
  await userEvent.click(
    (await screen.findAllByRole('button', { name: 'Cerrar sesión' }))[0] as HTMLElement,
  );
  expect(await screen.findByText('Ingresa a tu cuenta')).toBeInTheDocument();
  expect(calls.some((c) => c.key === 'DELETE /session')).toBe(true);
});
