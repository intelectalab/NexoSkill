import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { InstitutionPage } from '../institution/InstitutionPage';
import { PLAIN } from '../template';
import type { Page, Section } from './api';
import { blankItem, newSection } from './sections';

const part = (kind: Section['kind'], more: Partial<Section> = {}): Section => ({
  ...newSection(kind, kind.toLowerCase()),
  ...more,
});
const page = (sections: Section[], more: Partial<Page> = {}): Page => ({
  sections,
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
  await userEvent.click(screen.getByRole('button', { name: 'Apagar' }));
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
