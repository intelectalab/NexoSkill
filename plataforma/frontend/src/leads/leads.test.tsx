import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { InstitutionPage } from '../institution/InstitutionPage';
import { PlatformApp } from '../platform/PlatformApp';
import { PLAIN } from '../template';
import { nextLook, soles } from './look';
import { whatsappUrl } from './texts';

const lead = (more = {}) => ({
  id: 'l1',
  name: 'Andrés Pinto',
  first_name: 'Andrés',
  last_name: 'Pinto',
  email: 'andres@cumbre.test',
  phone: '999 888 777',
  interest: 'Academia Cumbre',
  size: 140,
  source: 'WEB',
  kind: 'academy',
  stage_id: 'nuevo',
  owner_id: 'yo',
  owner: 'Rosa',
  amount: '290.00',
  close_on: '2027-01-20',
  plan: 'Inicial',
  tags: [],
  no_contact: false,
  client_id: null,
  trial_until: null,
  at: '2026-12-20T12:00:00+00:00',
  last_at: null,
  next: null,
  ...more,
});
const opened = (more = {}) => ({
  ...lead(),
  message: 'Queremos probar.',
  origin: null,
  ruc: null,
  city: 'Arequipa',
  uses_now: 'Moodle',
  consented: true,
  lost_reason: null,
  notes: [],
  tasks: [],
  contacts: [],
  proposals: [],
  twins: [],
  ...more,
});
const stages = [
  { id: 'nuevo', name: 'Nuevo', kind: 'NEW', chance: 10 },
  { id: 'hablando', name: 'En conversación', kind: 'OPEN', chance: 30 },
  { id: 'ganado', name: 'Ganado', kind: 'WON', chance: 100 },
  { id: 'perdido', name: 'Perdido', kind: 'LOST', chance: 0 },
];
const setup = {
  me: 'yo',
  stages,
  people: [
    { id: 'yo', name: 'Rosa' },
    { id: 'eva', name: 'Eva' },
  ],
  plans: ['Inicial'],
  interests: [],
  tags: [],
  views: [{ id: 'v1', name: 'Web', shared: true, mine: false, filters: { source: 'WEB' } }],
  summary: {
    today: 2,
    open: '4140.00',
    expected: { month: '2027-01', amount: '1780.00' },
    one_of: 4,
  },
};
const board = (first = [lead()]) =>
  stages.map((s, i) => ({
    id: s.id,
    count: i === 0 ? first.length : 0,
    amount: i === 0 ? '290' : '0',
    data: i === 0 ? first : [],
  }));

let routes: Record<string, unknown>;
let sent: { key: string; query: string; body: unknown }[];
const body = (key: string) => sent.findLast((s) => s.key === key)?.body;
const asked = (key: string) => sent.findLast((s) => s.key === key)?.query;
const at = '/platform/leads';

const team = (
  path = '/prospectos',
  permissions = ['institutions.view', 'institutions.edit', 'leads'],
) => {
  history.replaceState(null, '', path);
  routes['GET /platform/session'] = {
    data: { id: 'yo', name: 'Rosa', email: 'r@x.test', permissions },
  };
  render(<PlatformApp />);
};

beforeEach(() => {
  sent = [];
  localStorage.clear();
  routes = {
    [`GET ${at}/setup`]: { data: setup },
    [`GET ${at}/board`]: { data: board() },
    [`GET ${at}/l1`]: { data: opened() },
  };
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const [path = '', query = ''] = url.replace('/api/v1', '').split('?');
    const key = `${init.method ?? 'GET'} ${path}`;
    sent.push({
      key,
      query: decodeURIComponent(query),
      body: typeof init.body === 'string' ? JSON.parse(init.body) : null,
    });
    const answer = routes[key];
    if (answer === undefined) return Promise.reject(new Error(`Sin respuesta: ${key}`));
    return Promise.resolve(
      answer instanceof Response ? answer.clone() : new Response(JSON.stringify(answer)),
    );
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('escribe los montos sin céntimos de más y sabe abrir WhatsApp', () => {
  expect(soles('590.00')).toBe('S/\u00a0590');
  expect(soles('590.50')).toBe('S/\u00a0590.50');
  expect(whatsappUrl('999 888 777')).toBe('https://wa.me/51999888777');
  expect(whatsappUrl('123')).toBeNull();
});

it('dice si lo que sigue falta, está atrasado, toca hoy o es después', () => {
  const now = new Date('2026-12-21T15:00:00');
  const step = {
    id: 's',
    kind: 'MEETING' as const,
    title: 'Demo',
    on: '2026-12-25',
    time: '11:00',
  };
  expect(nextLook(null, now).text).toBe('Sin próximo paso');
  expect(nextLook(step, now).text).toBe('Demo, vie 25 11:00');
  expect(nextLook({ ...step, on: '2026-12-21' }, now)).toMatchObject({ text: 'Demo, hoy 11:00' });
  expect(nextLook({ ...step, on: '2026-12-19' }, now)).toEqual({
    text: 'Atrasado 2 días',
    tone: 'bg-bad-soft text-bad',
  });
  expect(nextLook({ ...step, kind: 'TRIAL', on: '2026-12-27' }, now).text).toBe(
    'Termina en 6 días',
  );
});

it('el tablero muestra lo que hay en juego y pasa una tarjeta con su lista', async () => {
  team();
  expect(await screen.findByText('S/ 4,140 al mes')).toBeVisible();
  expect(screen.getByText('Se espera cerrar en enero')).toBeVisible();
  const column = await screen.findByRole('region', { name: 'Nuevo' });
  expect(within(column).getByText('Sin próximo paso')).toBeVisible();
  routes[`PUT ${at}/l1`] = { data: opened({ stage_id: 'hablando' }) };
  await userEvent.selectOptions(
    within(column).getByRole('combobox', { name: 'Mover a otra etapa: Academia Cumbre' }),
    'hablando',
  );
  await waitFor(() => expect(body(`PUT ${at}/l1`)).toEqual({ stage_id: 'hablando' }));
});

it('arrastrar a «Perdido» pide el motivo antes de moverla', async () => {
  team();
  const card = (await screen.findByRole('link', { name: 'Academia Cumbre' })).closest('li');
  const data = { setData: vi.fn(), effectAllowed: '' };
  fireEvent.dragStart(card as HTMLElement, { dataTransfer: data });
  const lost = screen.getByRole('region', { name: 'Perdido' });
  fireEvent.dragOver(lost);
  fireEvent.drop(lost);
  await userEvent.type(await screen.findByLabelText('Motivo'), 'Muy caro');
  expect(body(`PUT ${at}/l1`)).toBeUndefined();
  routes[`PUT ${at}/l1`] = { data: opened({ stage_id: 'perdido' }) };
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() =>
    expect(body(`PUT ${at}/l1`)).toEqual({ stage_id: 'perdido', lost_reason: 'Muy caro' }),
  );
});

it('filtra, guarda la vista y vuelve a la del equipo', async () => {
  team();
  await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Fecha' }), 'LATE');
  await waitFor(() => expect(asked(`GET ${at}/board`)).toBe('when=LATE'));
  await userEvent.click(screen.getByRole('button', { name: 'Guardar vista' }));
  await userEvent.type(screen.getByRole('textbox', { name: 'Nombre' }), 'Atrasados');
  const mine = {
    id: 'v2',
    name: 'Atrasados',
    shared: false,
    mine: true,
    filters: { when: 'LATE' },
  };
  routes[`POST ${at}/views`] = { data: { ...setup, views: [...setup.views, mine] } };
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() =>
    expect(body(`POST ${at}/views`)).toEqual({
      name: 'Atrasados',
      shared: false,
      filters: { when: 'LATE' },
    }),
  );
  const views = screen.getByRole('combobox', { name: 'Vista guardada' });
  await waitFor(() => expect(views).toHaveValue('v2'));
  await userEvent.selectOptions(views, 'v1');
  await waitFor(() => expect(asked(`GET ${at}/board`)).toBe('source=WEB'));
});

it('en la lista se eligen varios y se les escribe a la vez', async () => {
  const meta = { total: 2, page: 1, pages: 1 };
  routes[`GET ${at}`] = { data: [lead(), lead({ id: 'l2', interest: 'Nido Arcoíris' })], meta };
  team();
  await userEvent.click(await screen.findByRole('button', { name: 'Lista' }));
  const table = await screen.findByRole('table', { name: 'Interesados' });
  expect(within(table).getByRole('columnheader', { name: 'Al mes' })).toBeVisible();
  await userEvent.click(screen.getByRole('checkbox', { name: 'Elegir todos' }));
  expect(screen.getByText('2 elegidos')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Etiquetar' }));
  await userEvent.type(screen.getByRole('textbox', { name: 'Etiqueta' }), 'verano');
  routes[`POST ${at}/several`] = { data: { done: 1, skipped: 1 } };
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByText('Listo: 1 interesado. 1 quedó igual.')).toBeInTheDocument();
  expect(body(`POST ${at}/several`)).toEqual({ ids: ['l1', 'l2'], do: 'tag', tag: 'verano' });

  await userEvent.click(screen.getByRole('button', { name: 'Columnas' }));
  await userEvent.click(screen.getByRole('checkbox', { name: 'Origen' }));
  await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  expect(screen.queryByRole('columnheader', { name: 'Origen' })).toBeNull();
});

it('el calendario junta lo que hay que hacer y lo marca como hecho', async () => {
  const todo = {
    id: 't1',
    kind: 'CALL',
    title: 'Llamar',
    on: '2020-01-10',
    time: null,
    url: null,
    done: false,
  };
  routes[`GET ${at}/agenda`] = {
    data: [{ ...todo, lead: { id: 'l1', name: 'Andrés Pinto', interest: 'Academia Cumbre' } }],
  };
  routes[`PUT ${at}/l1/tasks/t1`] = { data: opened() };
  team();
  await userEvent.click(await screen.findByRole('button', { name: 'Calendario' }));
  expect(await screen.findByText('Atrasado')).toBeVisible();
  await userEvent.click(
    screen.getByRole('checkbox', { name: 'Marcar como hecha: Llamar, Academia Cumbre' }),
  );
  await waitFor(() => expect(body(`PUT ${at}/l1/tasks/t1`)).toEqual({ done: true }));
});

it('el pronóstico suma por mes y dice de dónde llegan los que se ganan', async () => {
  routes[`GET ${at}/forecast`] = {
    data: {
      months: [
        { month: '2027-01', open: '2370.00', likely: '1780.00', count: 3, won: '590.00' },
        { month: null, open: '100.00', likely: '10.00', count: 1, won: '0' },
      ],
      stages: [{ id: 'nuevo', name: 'Nuevo', days: 1.5 }],
      sources: [{ source: 'BLOG', closed: 4, won: 1 }],
    },
  };
  team();
  await userEvent.click(await screen.findByRole('button', { name: 'Pronóstico' }));
  const row = await screen.findByRole('row', { name: /enero de 2027/ });
  expect(row).toHaveTextContent('S/ 1,780');
  expect(screen.getByText('Sin fecha de cierre')).toBeVisible();
  expect(screen.getByText('1.5 días')).toBeVisible();
  expect(screen.getByText('1 de 4')).toBeVisible();
});

it('la ficha se abre por su dirección, anota una llamada y agenda una demo', async () => {
  team('/prospectos/l1');
  const card = await screen.findByRole('dialog', { name: 'Academia Cumbre' });
  expect(card).toHaveTextContent(
    'Andrés Pinto · Academia · Arequipa · 140 alumnos · hoy usa Moodle',
  );
  expect(within(card).getByRole('link', { name: 'WhatsApp' })).toHaveAttribute(
    'href',
    'https://wa.me/51999888777',
  );
  await userEvent.selectOptions(within(card).getByRole('combobox', { name: 'Responsable' }), 'eva');
  expect(body(`PUT ${at}/l1`)).toEqual({ owner_id: 'eva' });

  await userEvent.click(within(card).getByRole('button', { name: 'Agendar demo' }));
  const form = await screen.findByRole('dialog', { name: 'Agendar demo' });
  fireEvent.change(within(form).getByLabelText('Qué día'), { target: { value: '2027-01-08' } });
  fireEvent.change(within(form).getByLabelText('Hora'), { target: { value: '11:00' } });
  const next = { id: 't1', kind: 'MEETING', title: 'Demo', on: '2027-01-08', time: '11:00' };
  routes[`POST ${at}/l1/tasks`] = {
    data: opened({ next, tasks: [{ ...next, url: null, done: false }] }),
  };
  await userEvent.click(within(form).getByRole('button', { name: 'Guardar' }));
  await waitFor(() =>
    expect(body(`POST ${at}/l1/tasks`)).toEqual({
      title: 'Demo',
      kind: 'MEETING',
      on: '2027-01-08',
      time: '11:00',
      url: '',
      invite: true,
    }),
  );
  await userEvent.click(screen.getByRole('button', { name: 'Tareas' }));
  expect(await screen.findByRole('checkbox', { name: 'Marcar como hecha: Demo' })).toBeVisible();
});

it('a quien pidió que no lo contacten no se le ofrece llamar ni escribir', async () => {
  routes[`GET ${at}/l1`] = { data: opened({ no_contact: true }) };
  team('/prospectos/l1');
  expect(await screen.findByText('Pidió que no lo contacten.')).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Llamar' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Correo' })).toBeNull();
});

it('si ya hay alguien igual, lo muestra antes de repetirlo', async () => {
  team();
  await userEvent.click(await screen.findByRole('button', { name: 'Nuevo interesado' }));
  await userEvent.type(screen.getByRole('textbox', { name: 'Nombres' }), 'Andrés');
  await userEvent.type(screen.getByRole('textbox', { name: 'Teléfono o WhatsApp' }), '999888777');
  const twins = [{ id: 'l1', name: 'Andrés Pinto', interest: 'Academia Cumbre' }];
  routes[`POST ${at}`] = new Response(
    JSON.stringify({ code: 'REPEATED', message: 'Ya hay alguien.', twins }),
    { status: 409 },
  );
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Academia Cumbre');
  await userEvent.click(screen.getByRole('button', { name: 'Agregar de todos modos' }));
  expect(body(`POST ${at}`)).toMatchObject({ name: 'Andrés', anyway: true });
  await userEvent.click(screen.getByRole('button', { name: 'Abrir su ficha: Academia Cumbre' }));
  expect(await screen.findByRole('dialog', { name: 'Academia Cumbre' })).toBeVisible();
});

it('crea el aula de prueba con lo que ya se sabe', async () => {
  team('/prospectos/l1');
  await userEvent.click(await screen.findByRole('button', { name: 'Crear prueba' }));
  const form = await screen.findByRole('dialog', { name: 'Crear prueba de 30 días' });
  expect(within(form).getByRole('textbox', { name: 'Dirección' })).toHaveValue('academia-cumbre');
  expect(within(form).getByRole('textbox', { name: 'Apellidos' })).toHaveValue('Pinto');
  routes[`POST ${at}/l1/client`] = { data: opened({ client_id: 'c', trial_until: '2027-01-20' }) };
  await userEvent.click(within(form).getByRole('button', { name: 'Crear institución' }));
  expect(await screen.findByText(/La prueba termina el 20 de enero de 2027/)).toBeVisible();
  expect(body(`POST ${at}/l1/client`)).toMatchObject({
    name: 'Academia Cumbre',
    level: 'ACADEMY',
    trial: true,
    invite: true,
    first_name: 'Andrés',
    email: 'andres@cumbre.test',
  });
});

it('quien no crea instituciones no ve «Crear prueba»', async () => {
  team('/prospectos/l1', ['leads']);
  await screen.findByRole('dialog', { name: 'Academia Cumbre' });
  expect(screen.queryByRole('button', { name: 'Crear prueba' })).toBeNull();
});

it('las etapas se reordenan y la de entrada no se quita', async () => {
  team();
  await screen.findByRole('region', { name: 'Nuevo' });
  await userEvent.click(screen.getByRole('button', { name: 'Editar etapas' }));
  expect(screen.getByRole('button', { name: 'Quitar Nuevo' })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: 'Agregar etapa' }));
  await userEvent.type(screen.getByRole('textbox', { name: 'Nombre de la etapa 3' }), 'Visita');
  await userEvent.click(screen.getByRole('button', { name: 'Subir Visita' }));
  routes[`PUT ${at}/stages`] = { data: setup };
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => expect(body(`PUT ${at}/stages`)).toBeDefined());
  const { stages: saved } = body(`PUT ${at}/stages`) as { stages: { name: string }[] };
  expect(saved.map((s) => s.name)).toEqual([
    'Nuevo',
    'Visita',
    'En conversación',
    'Ganado',
    'Perdido',
  ]);
  expect(saved[1]).toEqual({ name: 'Visita', chance: '50' });
});

it('en una institución manda la persona, sin precios al mes ni aulas de prueba', async () => {
  history.replaceState(null, '', '/ventas/prospectos/l1');
  routes = {
    'GET /notices': { data: { unread: 0, items: [] } },
    'GET /institution': {
      data: {
        name: 'Uno',
        brand_color: '#0b6f5a',
        level: 'SCHOOL',
        logo: null,
        template: { ...PLAIN, off: [] },
      },
    },
    'GET /session': {
      data: {
        id: 'yo',
        first_name: 'Ana',
        last_name: 'D',
        email: null,
        role: 'COORDINATOR',
        permissions: null,
      },
    },
    'GET /sales/leads/setup': { data: setup },
    'GET /sales/leads/board': { data: board() },
    'GET /sales/leads/l1': {
      data: opened({ kind: null, stage_id: 'ganado', interest: 'Álgebra' }),
    },
  };
  render(<InstitutionPage />);
  const card = await screen.findByRole('dialog', { name: 'Andrés Pinto' });
  expect(card).toHaveTextContent('crea su cuenta en Estudiantes');
  expect(within(card).queryByRole('button', { name: /Crear/ })).toBeNull();
  expect(screen.getByText('S/ 4,140')).toBeInTheDocument();
  expect(location.pathname).toBe('/ventas/prospectos/l1');
  await userEvent.click(within(card).getByRole('button', { name: 'Cerrar' }));
  expect(location.pathname).toBe('/ventas/prospectos');
});

it('NexoSkill envía campañas, elige el plan de la lista y ve qué trajo cada anuncio', async () => {
  routes[`GET ${at}/setup`] = {
    data: { ...setup, products: [{ id: 'p1', title: 'Profesional', bundle: false }] },
  };
  routes[`GET ${at}/campaigns/audience`] = {
    data: { total: 3, can: 2, without: { refused: 0, unasked: 1, address: 0 } },
  };
  routes[`GET ${at}/forecast`] = {
    data: {
      months: [],
      stages: [],
      sources: [],
      campaigns: [{ name: 'Colegios enero', count: 5, won: 1, clients: 2 }],
    },
  };
  team();
  await userEvent.click(await screen.findByRole('button', { name: 'Enviar campaña' }));
  expect(await screen.findByText('3 interesados: se puede escribir a 2.')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  await userEvent.click(screen.getByRole('button', { name: 'Pronóstico' }));
  expect(
    await screen.findByText('5 interesados · 2 instituciones con aula · 1 ganado'),
  ).toBeVisible();
  cleanup();

  team('/prospectos/l1');
  await userEvent.click(await screen.findByRole('button', { name: 'Datos' }));
  // El que se escribió antes sigue ahí, y se puede cambiar por uno de la lista
  const plan = screen.getByLabelText('Plan que le interesa');
  expect(plan).toHaveDisplayValue('Inicial');
  await userEvent.selectOptions(plan, 'Profesional');
  routes[`PUT ${at}/l1`] = { data: opened({ product: 'p1', plan: 'Profesional' }) };
  await userEvent.click(screen.getByRole('button', { name: 'Guardar datos' }));
  expect(body(`PUT ${at}/l1`)).toMatchObject({ product: 'p1', last_name: 'Pinto' });
});
