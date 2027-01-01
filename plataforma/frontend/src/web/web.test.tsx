import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { InstitutionPage } from '../institution/InstitutionPage';
import { pendingBuy } from '../sales/pendingBuy';
import { PLAIN } from '../template';
import type { Page, Section } from './api';
import { PRESETS, withPreset } from './presets';
import { blankItem, LOOKS, newSection } from './sections';

const part = (kind: Section['kind'], more: Partial<Section> = {}): Section => ({
  ...newSection(kind, kind.toLowerCase()),
  ...more,
});
const page = (sections: Section[], more: Partial<Page> = {}): Page => ({
  sections,
  notice: null,
  notice_to: null,
  float: false,
  motion: false,
  foot: null,
  phone: null,
  email: null,
  address: null,
  whatsapp: null,
  facebook: null,
  instagram: null,
  tiktok: null,
  youtube: null,
  linkedin: null,
  seo_title: null,
  seo_text: null,
  seo_image: null,
  terms: null,
  privacy: null,
  ...more,
});
const course = (title: string, featured: boolean) => ({
  id: title,
  title,
  summary: null,
  cover: null,
  sections: [],
  free: 0,
  price: '80.00',
  parts: 1,
  featured,
  closed: null,
});
const stock = {
  sells: true,
  courses: [course('Álgebra', true), course('Química', false)],
  bundles: [],
  plans: [],
  campuses: [],
};
const hero = part('HERO', { title: 'Aprende hoy', button: 'Consultar', to: 'CONTACT' });
const state = { open: true, published_at: '2026-12-20T12:00:00+00:00', changed: false };
const setup = (more = {}) => ({
  ...stock,
  ...state,
  own_brand: true,
  draft: page([hero, part('COURSES'), part('FAQ', { on: false })]),
  ...more,
});

let routes: Record<string, unknown>;
let sent: { key: string; body: unknown }[];
const body = (key: string) => sent.findLast((s) => s.key === key)?.body as Partial<Page>;
const open = (path: string, { web = true, level = 'CENTER', role = '' } = {}) => {
  history.replaceState(null, '', path);
  delete routes['GET /institution'];
  routes = {
    'GET /institution': {
      data: {
        name: 'Centro Uno',
        brand_color: '#0b6f5a',
        level,
        logo: null,
        web,
        template: { ...PLAIN, off: [] },
      },
    },
    'GET /notices': { data: { unread: 0, items: [] } },
    ...routes,
    ...(role && {
      'GET /session': {
        data: { id: 'a', first_name: 'Ana', last_name: 'D', email: null, role, permissions: null },
      },
    }),
  };
  render(<InstitutionPage />);
};

beforeEach(() => {
  sent = [];
  routes = { 'GET /session': { data: null }, 'GET /session/classroom': { data: null } };
  Element.prototype.scrollIntoView = vi.fn();
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').split('?')[0] ?? ''}`;
    sent.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : null });
    const answer = routes[key];
    if (answer === undefined) return Promise.reject(new Error(`Sin respuesta: ${key}`));
    return Promise.resolve(
      answer instanceof Response ? answer.clone() : new Response(JSON.stringify(answer)),
    );
  });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

const visit = (sections: Section[], more: Partial<Page> = {}, own = {}) => {
  routes['GET /web'] = { data: { ...stock, ...own, page: page(sections, more) } };
};

it('quien llega sin ingresar ve la página pública, y de ahí pasa a ingresar', async () => {
  visit([hero, part('COURSES'), part('CONTACT')], { phone: '01 555', seo_title: 'Cursos en Lima' });
  open('/');
  expect(await screen.findByRole('heading', { level: 1, name: 'Aprende hoy' })).toBeVisible();
  await vi.waitFor(() => expect(document.title).toBe('Cursos en Lima'));
  const menu = screen.getByRole('navigation', { name: 'Secciones' });
  expect(
    within(menu)
      .getAllByRole('link')
      .map((a) => a.textContent),
  ).toEqual(['Cursos', 'Contacto']);
  expect(screen.getByRole('heading', { name: 'Álgebra' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Libro de Reclamaciones' })).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
  expect(location.pathname).toBe('/ingresar');
  expect(await screen.findByRole('heading', { name: 'Ingresa a tu cuenta' })).toBeVisible();
});

it('apagada, o con un enlace a otra pantalla, se abre el ingreso', async () => {
  open('/', { web: false });
  expect(await screen.findByRole('heading', { name: 'Ingresa a tu cuenta' })).toBeVisible();
  cleanup();
  open('/cursos/c1');
  expect(await screen.findByRole('heading', { name: 'Ingresa a tu cuenta' })).toBeVisible();
  expect(sent.some((s) => s.key === 'GET /web')).toBe(false);
});

it('en un jardín, después de «Ingresar» está su puerta de siempre', async () => {
  visit([hero]);
  open('/', { level: 'KINDER' });
  await userEvent.click(await screen.findByRole('button', { name: 'Ingresar' }));
  expect(await screen.findByRole('button', { name: /mamá o papá/i })).toBeVisible();
});

it('pide información por un curso, y lee los términos', async () => {
  visit([hero, part('COURSES', { all: false })], { terms: 'Se paga por adelantado.' });
  open('/');
  expect(await screen.findByRole('heading', { name: 'Álgebra' })).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Química' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Me interesa: Álgebra' }));
  expect(screen.getByRole('dialog', { name: 'Me interesa «Álgebra»' })).toBeVisible();
  cleanup();
  open('/');
  await userEvent.click(await screen.findByRole('button', { name: 'Términos' }));
  expect(screen.getByText('Se paga por adelantado.')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Privacidad' })).toBeNull();
});

const save = () => userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

const edit = async (more = {}) => {
  routes['GET /institution/web'] = { data: setup(more) };
  routes['PUT /institution/web'] = { data: { ...state, changed: true } };
  open('/pagina-publica', { role: 'COORDINATOR' });
  await screen.findByRole('heading', { name: 'Página pública' });
  return screen.getByRole('region', { name: 'Vista previa', hidden: true });
};

it('lo que se cambia se ve al lado y se guarda como borrador, sin publicarlo', async () => {
  const preview = await edit();
  const title = await screen.findByRole('textbox', { name: 'Título' });
  await userEvent.clear(title);
  await userEvent.type(title, 'Matrículas abiertas');
  expect(preview).toHaveTextContent('Matrículas abiertas');
  // Se ve al lado, pero no se guarda hasta presionar el botón
  expect(sent.some((s) => s.key === 'PUT /institution/web')).toBe(false);
  await save();
  await waitFor(() =>
    expect(body('PUT /institution/web').sections?.[0]?.title).toBe('Matrículas abiertas'),
  );
  expect(await screen.findByText(/Tienes cambios sin publicar/)).toBeVisible();
  expect(sent.some((s) => s.key === 'POST /institution/web/publish')).toBe(false);
  routes['POST /institution/web/publish'] = { data: state };
  await userEvent.click(screen.getByRole('button', { name: 'Publicar' }));
  expect(await screen.findByText('Publicada. Ya la ve cualquiera.')).toBeVisible();
});

it('las secciones se ordenan, se encienden, se agregan y se quitan', async () => {
  const preview = await edit();
  await userEvent.click(screen.getByRole('button', { name: 'Bajar Portada' }));
  await userEvent.click(screen.getByRole('checkbox', { name: 'Preguntas' }));
  // Vacía, ofrece llenarla ahí mismo
  expect(within(preview).getByRole('button', { name: 'Agregar pregunta' })).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Agregar sección' }));
  const dialog = screen.getByRole('dialog', { name: 'Agregar sección' });
  expect(within(dialog).queryByRole('button', { name: /^Portada/ })).toBeNull();
  await userEvent.click(within(dialog).getByRole('button', { name: /^Texto libre/ }));
  expect(screen.getByRole('heading', { name: 'Texto libre' })).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Editar: Cursos destacados' }));
  await userEvent.click(screen.getByRole('button', { name: 'Quitar esta sección' }));
  await userEvent.click(screen.getByRole('button', { name: 'Quitar' }));
  await save();
  await waitFor(() =>
    expect(body('PUT /institution/web').sections?.map((s) => [s.kind, s.on])).toEqual([
      ['HERO', true],
      ['FAQ', true],
      ['TEXT', true],
    ]),
  );
});

it('sin el permiso de su autor, lleva a la opinión que falta', async () => {
  const review = { ...blankItem, title: 'Rosa', text: 'Muy bueno' };
  await edit({ draft: page([hero, part('REVIEWS', { items: [review] })]) });
  const problem = 'Falta el permiso de Rosa para publicar su opinión.';
  routes['POST /institution/web/publish'] = new Response(
    JSON.stringify({ message: problem, errors: { 'sections.1.items.0.allowed': [problem] } }),
    { status: 422 },
  );
  await userEvent.click(screen.getByRole('button', { name: 'Publicar' }));
  expect(await screen.findByText(problem)).toBeVisible();
  const [permission] = screen.getAllByRole('checkbox', { name: /Me dio permiso/ });
  await userEvent.click(permission as HTMLElement);
  expect(screen.queryByText(problem)).toBeNull();
});

it('el contacto y las redes son de toda la página, y lo que está mal lo dice', async () => {
  await edit();
  await userEvent.click(screen.getByRole('button', { name: 'Datos de contacto y WhatsApp' }));
  routes['PUT /institution/web'] = new Response(
    JSON.stringify({ message: 'x', errors: { facebook: ['Copia la dirección completa.'] } }),
    { status: 422 },
  );
  await userEvent.type(screen.getByRole('textbox', { name: 'Facebook (opcional)' }), 'mipagina');
  // El mismo botón está dentro de la ventana
  await userEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Guardar cambios' }),
  );
  expect(await screen.findByText('Copia la dirección completa.')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Publicar', hidden: true })).toBeDisabled();
  expect(screen.getByRole('link', { name: 'Colores y letra', hidden: true })).toHaveAttribute(
    'href',
    '/apariencia',
  );
});

it('vuelve a una versión anterior, como borrador', async () => {
  await edit();
  const version = { id: 'v1', number: 1, at: '2026-12-01T12:00:00+00:00', author: 'Ana D' };
  routes['GET /institution/web/versions'] = {
    data: [{ ...version, id: 'v2', number: 2 }, version],
  };
  await userEvent.click(screen.getByRole('button', { name: 'Ver versiones' }));
  expect(await screen.findByText(/La que se ve ahora/)).toBeVisible();
  routes['POST /institution/web/versions/v1'] = {
    data: setup({ changed: true, draft: page([{ ...hero, title: 'La de antes' }]) }),
  };
  await userEvent.click(screen.getByRole('button', { name: 'Volver a esta: Versión 1' }));
  expect(await screen.findByRole('textbox', { name: 'Título' })).toHaveValue('La de antes');
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('sin marca propia quedan los textos y el contacto; y se puede apagar', async () => {
  await edit({ own_brand: false });
  expect(screen.getByText(/Tu plan permite cambiar los textos/)).toBeVisible();
  expect(screen.getByRole('checkbox', { name: 'Portada' })).toBeDisabled();
  for (const name of ['Bajar Portada', 'Agregar sección', 'Quitar esta sección'])
    expect(screen.queryByRole('button', { name })).toBeNull();
  expect(screen.queryByLabelText('Imagen')).toBeNull();
  routes['PUT /institution/web/open'] = { data: { ...state, open: false } };
  const shows = screen.getByRole('switch', { name: 'Mostrar la página pública' });
  expect(shows).toBeChecked();
  await userEvent.click(shows);
  expect(await screen.findByText(/Apagada: quien llega ve la pantalla de ingreso/)).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Abrir la página' })).toBeNull();
});

it('se escribe sobre la misma página, se deshace, y un enlace no saca de la pantalla', async () => {
  const preview = await edit({
    draft: page([
      hero,
      part('FAQ', { items: [{ ...blankItem, title: '¿Hay clases?', text: 'Sí' }] }),
    ]),
  });
  const live = within(preview);
  const title = live.getByRole('textbox', { name: 'Título de Portada' });
  await userEvent.clear(title);
  await userEvent.type(title, 'Ven a estudiar');
  await userEvent.type(live.getByRole('textbox', { name: 'Respuesta, 1' }), ', siempre');
  await userEvent.click(live.getByRole('button', { name: 'Agregar pregunta' }));
  await save();
  await waitFor(() => expect(body('PUT /institution/web').sections?.[1]?.items).toHaveLength(2));
  expect(body('PUT /institution/web').sections?.[0]?.title).toBe('Ven a estudiar');
  expect(body('PUT /institution/web').sections?.[1]?.items[0]?.text).toBe('Sí, siempre');
  await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }));
  expect(live.queryByRole('textbox', { name: 'Respuesta, 2' })).toBeNull();
  await userEvent.click(live.getByRole('link', { name: 'Libro de Reclamaciones' }));
  expect(location.pathname).toBe('/pagina-publica');
  // Desde la misma sección se oculta, y sin marca propia no hay esos botones
  await userEvent.click(live.getByRole('button', { name: /^Ocultar la sección Preguntas/ }));
  expect(live.queryByRole('textbox', { name: 'Pregunta, 1' })).toBeNull();
  cleanup();
  const plain = within(await edit({ own_brand: false }));
  expect(plain.getByRole('textbox', { name: 'Título de Portada' })).toBeVisible();
  expect(plain.queryByRole('button', { name: /^Quitar la sección/ })).toBeNull();
});

it('el diseño se cambia en un solo lugar, y se duplica o se guarda la sección', async () => {
  const why = part('WHY', {
    title: 'Razones',
    items: [{ ...blankItem, title: 'Horario flexible' }],
  });
  routes = {
    ...routes,
    'GET /institution/web': { data: setup({ draft: page([hero, why]) }) },
    'PUT /institution/web': { data: state },
    'POST /institution/web/designs': { data: [], shared: [] },
  };
  open('/pagina-publica', { role: 'COORDINATOR' });
  const area = await screen.findByRole('group', { name: 'Sección Por qué estudiar aquí' });
  // En su forma de siempre no se ven las razones de la lista
  expect(screen.queryByRole('heading', { name: /Horario flexible/ })).toBeNull();
  await userEvent.click(
    within(area).getByRole('button', { name: 'Diseño de Por qué estudiar aquí' }),
  );
  const design = within(screen.getByRole('group', { name: 'Diseño de Por qué estudiar aquí' }));
  await userEvent.click(design.getByRole('button', { name: 'Tarjetas' }));
  await userEvent.click(design.getByRole('button', { name: 'Tu color' }));
  await userEvent.click(design.getByRole('button', { name: 'Al centro' }));
  await save();
  await waitFor(() =>
    expect(body('PUT /institution/web').sections?.[1]).toMatchObject({
      look: 'CARDS',
      tone: 'BRAND',
      align: 'CENTER',
      title: 'Razones',
    }),
  );
  await userEvent.click(design.getByRole('button', { name: 'Duplicar' }));
  await save();
  await waitFor(() =>
    expect(body('PUT /institution/web').sections?.map((s) => s.id)).toEqual([
      'hero',
      'why',
      'why-2',
    ]),
  );
});

it('empezar con un diseño conserva lo escrito y completa lo que falta', () => {
  const now = page([
    hero,
    part('FAQ', { items: [{ ...blankItem, title: '¿Hay beca?', text: 'Sí' }] }),
    part('TEXT', { title: 'Convenios', text: 'Con tres empresas.' }),
    part('GALLERY'),
  ]);
  const company = PRESETS.find((p) => p.id === 'company');
  if (!company) throw new Error('Falta');
  const next = withPreset(now, company, { sells: false });
  // Sin ventas no hay cursos ni formulario
  expect(next.map((s) => s.kind)).toEqual([
    'HERO',
    'LOGOS',
    'STATS',
    'WHY',
    'REVIEWS',
    'FAQ',
    'TEXT',
    'GALLERY',
  ]);
  expect(next[0]).toMatchObject({ title: 'Aprende hoy', button: 'Consultar', look: 'SIDE' });
  expect(next.find((s) => s.kind === 'TEXT')).toMatchObject({
    on: true,
    text: 'Con tres empresas.',
  });
  // Vacía y sin lugar en el diseño: queda apagada, no se borra
  expect(next.find((s) => s.kind === 'GALLERY')).toMatchObject({ on: false });
  for (const preset of PRESETS) {
    const all = withPreset(now, preset, { sells: true });
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
    for (const one of all) expect(LOOKS[one.kind]).toContain(one.look);
  }
});

it('el aviso, el botón de WhatsApp y las secciones nuevas se ven en la página', async () => {
  visit(
    [
      hero,
      part('STATS', { items: [{ ...blankItem, title: '500', detail: 'alumnos' }] }),
      part('EVENTS', { items: [{ ...blankItem, title: 'Charla', detail: '15 de marzo' }] }),
      part('MAP'),
      part('ASK'),
    ],
    {
      notice: 'Matrícula abierta',
      notice_to: 'CONTACT',
      float: true,
      whatsapp: '51999888777',
      address: 'Av. Perú 123, Lima',
    },
  );
  routes['POST /web/leads'] = new Response(null, { status: 204 });
  open('/');
  expect(await screen.findByText('500')).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Charla' })).toBeVisible();
  expect(screen.getByTitle('Contenido de Google Maps')).toHaveAttribute(
    'src',
    'https://www.google.com/maps?q=Av.%20Per%C3%BA%20123%2C%20Lima&output=embed',
  );
  expect(screen.getByRole('link', { name: 'Escribir por WhatsApp' })).toHaveAttribute(
    'href',
    'https://wa.me/51999888777',
  );
  await userEvent.type(screen.getByLabelText('Nombre'), 'Rosa Díaz');
  await userEvent.type(screen.getByLabelText('Teléfono o WhatsApp'), '987654321');
  await userEvent.click(screen.getByRole('checkbox'));
  await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  await waitFor(() =>
    expect(body('POST /web/leads')).toMatchObject({ name: 'Rosa Díaz', phone_country: 'PE' }),
  );
  await userEvent.click(screen.getByRole('button', { name: 'Matrícula abierta' }));
  expect(await screen.findByRole('dialog')).toBeVisible();
});

const ID = '11111111-2222-4333-8444-555555555555';
const sewing = {
  ...course('Costura', false),
  id: ID,
  buy: true,
  sections: [{ title: 'Primeras puntadas', items: 2 }],
};

it('la tarjeta cuenta lo que se eligió y omite lo que el curso no tiene', async () => {
  const full = { ...sewing, certificate: true, access_days: 90, category: 'Oficios' };
  const bare = { ...course('Bordado', false), certificate: false, access_days: null };
  const own = { courses: [full, bare] };
  visit([part('COURSES')], {}, own);
  open('/');
  // Sin tocar nada, lo de siempre
  expect(await screen.findAllByText('S/ 80.00')).toHaveLength(2);
  expect(screen.getByText('Oficios')).toBeVisible();
  expect(screen.queryByText(/Entrega certificado/)).toBeNull();
  cleanup();
  visit([part('COURSES', { show: ['CERTIFICATE', 'ACCESS'] })], {}, own);
  open('/');
  expect(await screen.findByText('Acceso por 90 días · Entrega certificado')).toBeVisible();
  expect(screen.getAllByText(/certificado/)).toHaveLength(1);
  for (const gone of ['S/ 80.00', 'Oficios', 'Qué trae'])
    expect(screen.queryByText(gone)).toBeNull();
  // Sin precio a la vista no se ofrece pagarlo
  expect(screen.queryByRole('button', { name: /^Comprar/ })).toBeNull();
  expect(screen.getByRole('button', { name: 'Me interesa: Costura' })).toBeVisible();
});

it('en el editor se elige qué mostrar en cada tarjeta, y se ve al momento', async () => {
  const preview = await edit();
  expect(within(preview).getAllByText('S/ 80.00')).toHaveLength(2);
  await userEvent.click(screen.getByRole('button', { name: 'Editar: Cursos destacados' }));
  const group = within(
    screen.getByRole('group', { name: 'Qué mostrar en cada tarjeta', hidden: true }),
  );
  const box = (name: string) => group.getByRole('checkbox', { name, hidden: true });
  expect(box('Precio y cuotas')).toBeChecked();
  expect(box('Si entrega certificado')).not.toBeChecked();
  await userEvent.click(box('Precio y cuotas'));
  await userEvent.click(box('Si entrega certificado'));
  expect(within(preview).queryByText('S/ 80.00')).toBeNull();
  await save();
  await waitFor(() => {
    const show = body('PUT /institution/web').sections?.[1]?.show;
    expect(show).toContain('CERTIFICATE');
    expect(show).not.toContain('PRICE');
  });
});

it('la imagen y el nombre abren «Qué trae» y llevan al botón, también con el teclado', async () => {
  visit([part('COURSES')], {}, { courses: [sewing] });
  open('/');
  const name = await screen.findByRole('button', { name: 'Costura' });
  const inside = screen.getByText('Primeras puntadas');
  const want = screen.getByRole('button', { name: 'Me interesa: Costura' });
  expect(inside).not.toBeVisible();
  name.focus();
  await userEvent.keyboard('{Enter}');
  expect(inside).toBeVisible();
  expect(want).toHaveFocus();
  cleanup();
  open('/');
  await screen.findByRole('button', { name: 'Costura' });
  await userEvent.click(document.querySelector('[data-art]') as HTMLElement);
  expect(screen.getByText('Primeras puntadas')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Me interesa: Costura' })).toHaveFocus();
});

it('pregunta por WhatsApp con el curso ya escrito, solo si hay número', async () => {
  visit([part('COURSES')], { whatsapp: '51999888777' }, { courses: [sewing] });
  open('/');
  expect(
    await screen.findByRole('link', { name: 'Preguntar por WhatsApp: Costura' }),
  ).toHaveAttribute(
    'href',
    `https://wa.me/51999888777?text=${encodeURIComponent('Hola, quisiera información sobre el curso Costura de Centro Uno.')}`,
  );
  cleanup();
  visit([part('COURSES')], {}, { courses: [sewing] });
  open('/');
  await screen.findByRole('button', { name: 'Costura' });
  expect(screen.queryByRole('link', { name: /WhatsApp/ })).toBeNull();
});

const student = { id: 'a', first_name: 'Ana', last_name: 'D', email: null, role: 'STUDENT' };
const catalog = {
  data: [{ ...sewing, enrolled: false, order: null, trial: false }],
  bundles: [],
  plans: [],
  areas: [],
  subscription: null,
};

it('quien compra sin haber ingresado vuelve a su compra', async () => {
  visit([part('COURSES')], {}, { courses: [sewing, { ...course('Bordado', false), buy: false }] });
  open('/');
  await userEvent.click(await screen.findByRole('button', { name: 'Comprar: Costura' }));
  expect(screen.queryByRole('button', { name: 'Comprar: Bordado' })).toBeNull();
  expect(location.pathname).toBe('/ingresar');
  expect(await screen.findByText('Ingresa para seguir con tu compra.')).toBeVisible();
  routes['POST /session'] = { data: { ...student, permissions: null } };
  routes['GET /catalog'] = catalog;
  await userEvent.type(screen.getByLabelText('Correo o código'), 'ana@ejemplo.test');
  await userEvent.type(screen.getByLabelText('Contraseña'), 'una clave');
  await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
  expect(await screen.findByRole('dialog', { name: /Costura/ })).toBeVisible();
  expect(location.pathname).toBe('/catalogo');
  // Una sola vez: la próxima visita empieza donde siempre
  expect(localStorage.length).toBe(0);
});

it('al crear su cuenta desde el correo también vuelve, y nunca a una dirección de afuera', async () => {
  const keep = (value: unknown) => localStorage.setItem('compra:/', JSON.stringify(value));
  routes['GET /catalog'] = catalog;
  keep({ course: ID, at: Date.now() });
  open('/', { role: 'STUDENT' });
  expect(await screen.findByRole('dialog', { name: /Costura/ })).toBeVisible();
  for (const bad of [
    { course: 'https://otrositio.test', at: Date.now() },
    { course: '//otrositio.test', at: Date.now() },
    { course: ID, at: Date.now() - 25 * 60 * 60 * 1000 },
  ]) {
    keep(bad);
    expect(pendingBuy()).toBeNull();
  }
  localStorage.clear();
});

it('apagada, un enlace de un curso abre el ingreso, con el libro y los avisos legales a mano', async () => {
  routes['GET /web/legal'] = { data: { terms: 'Se paga por adelantado.', privacy: null } };
  open(`/?curso=${ID}`, { web: false });
  expect(await screen.findByRole('heading', { name: 'Ingresa a tu cuenta' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Libro de Reclamaciones' })).toBeVisible();
  await userEvent.click(await screen.findByRole('button', { name: 'Términos y condiciones' }));
  expect(screen.getByText('Se paga por adelantado.')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Política de privacidad' })).toBeNull();
  expect(sent.some((s) => s.key === 'GET /web')).toBe(false);
});
