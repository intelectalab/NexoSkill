import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { DetailsPage } from '../institution/DetailsPage';
import { InstitutionPage } from '../institution/InstitutionPage';
import { menuOf } from '../institution/menus';
import { PLAIN } from '../template';
import { worldsOf } from '../theme/brand';
import { contrast } from '../theme/contrast';
import { Areas } from './Areas';
import { Assignments } from './Assignments';
import { MyTraining } from './MyTraining';

let routes: Record<string, (body: never) => unknown>;
let sent: { key: string; body: unknown }[];
const body = (key: string) => sent.find((s) => s.key === key)?.body;
const button = (name: string | RegExp) => screen.getByRole('button', { name });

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
    const data = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    sent.push({ key, body: data });
    const route = routes[key];
    if (!route) return Promise.reject(new Error(`Sin respuesta: ${key}`));
    const answer = route(data as never);
    return Promise.resolve(answer instanceof Response ? answer : Response.json(answer));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const assignment = {
  id: 'a1',
  course_id: 'c1',
  course: 'Trabajo en altura',
  area: null,
  required: true,
  due_on: '2026-08-20',
  late: true,
  renew_months: 12,
  total: 240,
  ok: 185,
  reminded_today: false,
};
const all = (over = {}) => ({
  data: [{ ...assignment, ...over }],
  courses: [
    { id: 'c1', title: 'Trabajo en altura' },
    { id: 'c2', title: 'Uso de extintores' },
  ],
  areas: [{ id: 'o1', name: 'Operaciones' }],
});

it('asigna un curso a un área con su plazo, y recuerda a quien falta', async () => {
  routes = {
    'GET /training/assignments': () => all(),
    'POST /training/assignments': () => all(),
    'POST /training/assignments/a1/remind': () => all({ reminded_today: true }),
    'DELETE /training/assignments/a1': () => ({ ...all(), data: [] }),
  };
  render(<Assignments />);
  expect(await screen.findByText('185 de 240 al día · faltan 55')).toBeInTheDocument();
  expect(screen.getByText(/Toda la institución · obligatorio · .* · vale 12 meses/)).toBeVisible();
  expect(screen.getByText('Plazo vencido')).toBeInTheDocument();

  await userEvent.click(button(/Recordar a quienes faltan/));
  expect(await screen.findByRole('button', { name: /Recordado hoy/ })).toBeDisabled();

  await userEvent.click(button('Asignar un curso'));
  await userEvent.selectOptions(screen.getByLabelText('Curso'), 'c2');
  await userEvent.selectOptions(screen.getByLabelText('A quiénes'), 'o1');
  await userEvent.selectOptions(screen.getByLabelText('Cuánto vale'), 'No vence');
  await userEvent.click(button('Asignar'));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(body('POST /training/assignments')).toMatchObject({
    course_id: 'c2',
    area_id: 'o1',
    required: true,
    renew_months: null,
  });

  await userEvent.click(button('Quitar: Trabajo en altura'));
  await userEvent.click(button('Quitar'));
  expect(await screen.findByText('Aún no asignaste cursos.')).toBeInTheDocument();
});

it('las áreas muestran quién va mal y dejan ver solo las alertas', async () => {
  routes = {
    'GET /training/areas': () => ({
      data: [
        {
          id: 'o1',
          name: 'Operaciones',
          people: 84,
          responsible: { id: 'r', name: 'Eva Luna' },
          courses: [
            { id: 'a1', course: 'Trabajo en altura', ok: 79, total: 84 },
            { id: 'a2', course: 'Uso de extintores', ok: 51, total: 84 },
          ],
        },
        { id: 'o2', name: 'Oficina', people: 0, responsible: null, courses: [] },
      ],
      rest: { people: 0, courses: [] },
      percent: 77,
      missing: 33,
    }),
    'GET /training/areas/o1/members': () => ({ data: [] }),
    'POST /training/areas/o1/members': () => ({
      data: [{ id: 'p', first_name: 'Ana', last_name: 'Díaz', email: 'ana@uno.test', code: null }],
      added: 1,
      unknown: ['nadie@uno.test'],
    }),
  };
  render(<Areas />);
  expect(await screen.findByText('77%')).toBeInTheDocument();
  expect(screen.getByText('60% · alerta')).toBeInTheDocument();
  expect(screen.getByText('84 personas · Eva Luna')).toBeInTheDocument();
  await userEvent.click(button('Con alerta'));
  expect(screen.queryByText('Trabajo en altura')).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Oficina' })).not.toBeInTheDocument();

  await userEvent.click(button('Personas: Operaciones'));
  await userEvent.type(screen.getByLabelText(/O pega una lista/), 'ana@uno.test');
  await userEvent.click(button('Agregar la lista'));
  expect(await screen.findByText('Se agregó 1 persona.')).toBeInTheDocument();
  expect(screen.getByText(/nadie@uno.test/)).toBeInTheDocument();
  expect(button('Quitar a Ana Díaz')).toBeInTheDocument();
});

it('cada quien ve lo que le toca y vuelve a llevar lo que vence', async () => {
  const mine = (state: string, can_renew: boolean) => ({
    data: {
      area: 'Operaciones',
      courses: [
        {
          course_id: 'c1',
          title: 'Trabajo en altura',
          required: true,
          percent: 100,
          state,
          due_on: '2026-08-20',
          valid_until: '2027-01-10',
          renew_months: 12,
          can_renew,
        },
      ],
    },
  });
  routes = {
    'GET /training/mine': () => mine('OK', true),
    'POST /training/mine/c1/renew': () => mine('OK', false),
  };
  render(<MyTraining />);
  expect(await screen.findByRole('heading', { name: 'Estás al día' })).toBeInTheDocument();
  expect(screen.getByText(/Obligatorio · vale hasta el/)).toBeInTheDocument();
  await userEvent.click(button('Llevar otra vez: Trabajo en altura'));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.click(dialog.getByRole('button', { name: 'Llevar otra vez' }));
  expect(await screen.findByRole('link', { name: 'Abrir: Trabajo en altura' })).toHaveAttribute(
    'href',
    '/cursos/c1',
  );
});

it('una empresa asigna; en los demás se enciende en Plantilla', () => {
  const boss = { role: 'COORDINATOR', permissions: null } as const;
  const paths = (off: typeof PLAIN.off, level: 'COMPANY' | 'SCHOOL') =>
    menuOf(boss, { ...PLAIN, off, level }).map((i) => i.path);
  expect(paths([], 'COMPANY')).toEqual(
    expect.arrayContaining(['/capacitacion', '/capacitacion/areas', '/institucion']),
  );
  expect(paths(PLAIN.off, 'SCHOOL')).not.toContain('/capacitacion');
});

it('los tonos de la marca siempre dejan leer la letra blanca', () => {
  for (const color of ['#ffd400', '#0b6f5a', '#f5f5f5', '#000000'])
    for (const world of worldsOf(color)) expect(contrast(world, '#ffffff')).toBeGreaterThan(4.4);
});

const details = {
  name: 'Constructora Uno',
  slug: 'uno',
  level: 'COMPANY',
  legal_name: null,
  tax_id: null,
  address: null,
  contact_email: null,
  contact_phone: null,
  timezone: 'America/Lima',
  open_signup: false,
  google_login: false,
  idle_minutes: null,
};

it('la institución corrige su nombre, su RUC y abre el registro', async () => {
  const onSaved = vi.fn();
  routes = {
    'GET /institution/details': () => ({ data: details, google_ready: false }),
    'PUT /institution/details': (input: object) => ({ data: { ...details, ...input } }),
    'GET /grades/scales': () => new Response('{}', { status: 500 }),
  };
  render(<DetailsPage onSaved={onSaved} />);
  const name = await screen.findByLabelText('Nombre');
  await userEvent.clear(name);
  await userEvent.type(name, 'Constructora Dos');
  await userEvent.type(screen.getByLabelText('RUC'), '20123456789');
  await userEvent.click(screen.getByRole('checkbox', { name: /Registro abierto/ }));
  // Sin las llaves de Google no se ofrece
  expect(screen.getByRole('checkbox', { name: /Entrar con Google/ })).toBeDisabled();
  await userEvent.type(screen.getByLabelText(/Cerrar la sesión/), '30');
  await userEvent.click(button('Guardar datos'));
  expect(await screen.findByText(/quedaron guardados/)).toBeInTheDocument();
  expect(body('PUT /institution/details')).toMatchObject({
    name: 'Constructora Dos',
    tax_id: '20123456789',
    open_signup: true,
    idle_minutes: '30',
  });
  expect(onSaved).toHaveBeenCalledWith(
    expect.objectContaining({ name: 'Constructora Dos', signup: true, google: false }),
  );
});

const institution = (over = {}) => ({
  data: { name: 'Uno', brand_color: '#0b6f5a', level: 'SCHOOL', logo: null, ...over },
});

it('con el registro abierto, cualquiera crea su cuenta', async () => {
  routes = {
    'GET /institution': () => institution({ signup: true }),
    'GET /session': () => ({ data: null }),
    'POST /signup': () => new Response(null, { status: 204 }),
  };
  render(<InstitutionPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Crear mi cuenta' }));
  await userEvent.type(screen.getByLabelText('Nombres'), 'Ana');
  await userEvent.type(screen.getByLabelText('Apellidos'), 'Díaz');
  await userEvent.type(screen.getByLabelText('Correo'), 'ana@uno.test');
  await userEvent.type(screen.getByLabelText('Fecha de nacimiento'), '1999-03-02');
  await userEvent.click(button('Crear mi cuenta'));
  expect(await screen.findByRole('heading', { name: 'Revisa tu correo' })).toBeInTheDocument();
  expect(body('POST /signup')).toEqual({
    first_name: 'Ana',
    last_name: 'Díaz',
    email: 'ana@uno.test',
    birth_date: '1999-03-02',
  });
});

it('quien vuelve de Google entra, o lee por qué no; el código no queda en la dirección', async () => {
  history.replaceState(null, '', '/#google=abc&xyz');
  routes = {
    'GET /institution': () => institution({ google: true }),
    'GET /session': () => ({ data: null }),
    'POST /session/google/enter': () =>
      Response.json(
        { code: 'GOOGLE_UNKNOWN', message: 'No hay una cuenta con ese correo.' },
        { status: 404 },
      ),
  };
  render(<InstitutionPage />);
  expect(await screen.findByText('No hay una cuenta con ese correo.')).toBeInTheDocument();
  expect(location.hash).toBe('');
  expect(sent.filter((s) => s.key === 'POST /session/google/enter')).toHaveLength(1);
  expect(body('POST /session/google/enter')).toEqual({ code: 'abc', state: 'xyz' });
  expect(button('Entrar con Google')).toBeInTheDocument();
});

it('quien vuelve de Microsoft entra por su puerta, y el ingreso no lleva a otra institución', async () => {
  history.replaceState(null, '', '/#microsoft=abc&xyz');
  routes = {
    'GET /institution': () => institution({ name: 'Colegio Norte', microsoft: true }),
    'GET /session': () => ({ data: null }),
    'POST /session/microsoft/enter': () =>
      Response.json({ code: 'GOOGLE_UNKNOWN', message: 'Sin cuenta aquí.' }, { status: 404 }),
  };
  render(<InstitutionPage />);
  expect(await screen.findByText('Sin cuenta aquí.')).toBeInTheDocument();
  expect(location.hash).toBe('');
  expect(body('POST /session/microsoft/enter')).toEqual({ code: 'abc', state: 'xyz' });
  expect(button('Entrar con Microsoft')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Entrar con Google' })).toBeNull();
  expect(screen.queryByText('Ir a otra institución')).toBeNull();
  // La pestaña es suya: su nombre y sus iniciales, nunca lo del proveedor
  await waitFor(() => expect(document.title).toBe('Colegio Norte'));
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.href ?? '';
  expect(decodeURIComponent(icon)).toContain('>CN</text>');
});

it('sin marca propia en su plan solo cambia el logo', async () => {
  history.replaceState(null, '', '/apariencia');
  routes = {
    'GET /institution': () => institution({ own_brand: false }),
    'GET /session': () => ({
      data: { id: 'yo', first_name: 'L', last_name: 'P', email: null, role: 'COORDINATOR' },
    }),
  };
  render(<InstitutionPage />);
  expect(await screen.findByText(/Tu plan no incluye marca propia/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Guardar marca' })).not.toBeInTheDocument();
});
