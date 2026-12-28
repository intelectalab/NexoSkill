import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';

import { addressFor } from './address';
import type { Door, Landing } from './api';
import { comparePlans } from './compare';
import { LandingPage } from './LandingPage';
import { headOf, pages, solutionPath, SOLUTIONS } from './pages';
import { freeMonths } from './Plans';
import { findDoors } from './search';

const door = (name: string): Door => ({
  name,
  url: `https://nexoskill.test/${name.toLowerCase().replace(/\W+/g, '-')}`,
  level: 'SCHOOL',
  brand_color: '#0b6f5a',
  logo: null,
});
const landing = (more: Partial<Landing> = {}): Landing => ({
  title: 'Tu aula virtual',
  subtitle: 'Con {tipos} tipos de actividad',
  first_button: 'Pedir demo',
  second_button: 'Así funciona',
  notice: null,
  video_url: null,
  contact_email: null,
  contact_phone: null,
  whatsapp: null,
  plans: [],
  offered: [],
  questions: [],
  plan_questions: [],
  quotes: [],
  terms: null,
  privacy: null,
  form: true,
  hidden: [],
  ready: [],
  posts: [],
  images: {},
  credits: null,
  kinds: 58,
  institutions: [door('Colegio San Martín'), door('Nido Sol')],
  ...more,
});
/** Abre el sitio en esa dirección. */
const open = (path: string, data: Partial<Landing> = {}) => {
  history.replaceState(null, '', path);
  serve(landing(data));
  return render(<LandingPage />);
};
const serve = (data: Landing) =>
  vi.stubGlobal('fetch', (url: string) =>
    Promise.resolve(
      new Response(JSON.stringify({ data: url.endsWith('/landing/posts') ? data.posts : data })),
    ),
  );

// Estas páginas llegan aparte, y cargarlas la primera vez tarda si la máquina está ocupada: eso no es lo que se mide
beforeAll(async () => {
  await Promise.all([import('./ActivitiesPage'), import('./ServicePages')]);
}, 60_000);

// jsdom no desplaza
beforeAll(() => {
  Element.prototype.scrollIntoView = () => undefined;
  window.scrollTo = () => undefined;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('la portada cuenta los tipos de actividad y tiene sus partes', async () => {
  open('/', {
    notice: 'Matrícula abierta',
    contact_phone: '+51 (1) 234-567',
    whatsapp: '987 654 321',
  });
  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Tu aula virtual');
  expect(screen.getByText('Con 58 tipos de actividad')).toBeVisible();
  expect(screen.getByText('Matrícula abierta')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Pedir demo' })).toHaveAttribute(
    'href',
    '/solicitar-demo',
  );
  expect(screen.getByRole('link', { name: /234-567/ })).toHaveAttribute('href', 'tel:+511234567');
  expect(screen.getByRole('link', { name: 'Escribir por WhatsApp' })).toHaveAttribute(
    'href',
    'https://wa.me/51987654321',
  );
});

it('lo que no funciona todavía no se menciona, y al activarlo aparece', async () => {
  const { unmount } = open('/', { title: 'Uno' });
  await screen.findByRole('heading', { level: 1 });
  const page = () => document.body.textContent;
  expect(page()).not.toMatch(/SCORM|Moodle 5|tuinstitucion\.pe|dominio/);
  unmount();
  open('/', { ready: ['scorm', 'moodle', 'domain', 'export'] });
  await screen.findByRole('heading', { level: 1 });
  for (const said of ['SCORM 1.2 y 2004', 'Moodle 5.2 o superior', 'aula.tuinstitucion.pe'])
    expect(page()).toContain(said);
  expect(screen.getByText('¿Puedo usar mi propio dominio?')).toBeInTheDocument();
  expect(screen.getByText('¿Qué pasa con mis datos si me voy?')).toBeInTheDocument();
});

it('una parte oculta o vacía no se ve ni se ofrece en el menú', async () => {
  open('/', { hidden: ['try', 'tour'], form: false });
  const menu = await screen.findByRole('navigation', { name: 'Sitio' });
  expect(within(menu).getByRole('link', { name: 'Cómo funciona' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Precios' })).toBeNull();
  expect(screen.queryByRole('link', { name: /demo/i })).toBeNull();
  expect(screen.queryByText('Prueba una actividad como alumno')).toBeNull();
  // Sin video queda el panel de muestra, y dice que sus datos lo son
  expect(
    screen.getByRole('img', { name: /panel de empresas, con datos de ejemplo/ }),
  ).toBeVisible();
});

it('en la portada se elige la solución, y de ahí se va a su página', async () => {
  open('/');
  expect(await screen.findByRole('button', { name: 'Colegios' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(screen.getByRole('img', { name: /panel de colegios/ })).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Empresas' }));
  expect(
    screen.getByRole('img', { name: 'Dos profesionales preparan una capacitación' }),
  ).toBeVisible();
  await userEvent.click(screen.getByRole('link', { name: 'Ver la solución para empresas' }));
  expect(location.pathname).toBe('/soluciones/empresas');
  expect(await screen.findByText('Lo que tendrás desde el primer día')).toBeVisible();
});

it('la imagen que pone el equipo reemplaza a la inicial, con su encuadre', async () => {
  open('/soluciones/colegios', {
    images: {
      school: {
        url: '/api/v1/landing/images/school?v=1',
        alt: 'Un aula',
        x: 20,
        y: 80,
        author: 'Luz Rojas',
        source_url: 'https://fotos.test/1',
        license: 'CCBY',
      },
    },
  });
  const photo = await screen.findByRole('img', { name: 'Un aula' });
  expect(photo).toHaveAttribute('src', '/api/v1/landing/images/school?v=1');
  expect(screen.getByRole('link', { name: 'Foto de Luz Rojas' })).toHaveAttribute(
    'href',
    'https://fotos.test/1',
  );
  expect(photo).toHaveStyle({ objectPosition: '20% 80%' });
});

it('el recorrido se adelanta y dice lo que se ve', async () => {
  open('/');
  const bar = await screen.findByRole('slider', { name: 'Avance del video' });
  expect(screen.getByText('NexoSkill en 50 segundos')).toBeVisible();
  fireEvent.change(bar, { target: { value: '16' } });
  expect(screen.getByText(/Cada uno se abre al terminar el anterior/)).toBeVisible();
  expect(screen.getByText('16 / 50 s')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Reproducir' }));
  expect(screen.getByRole('button', { name: 'Pausar' })).toBeInTheDocument();
});

it('el reto se responde sin cuenta y explica por qué', async () => {
  open('/');
  await userEvent.click(await screen.findByRole('button', { name: 'Circuitos' }));
  await userEvent.click(screen.getByRole('button', { name: '8 A' }));
  expect(screen.getByText('No es esa.')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: '3 A' }));
  expect(screen.getByText(/12 ÷ 4 = 3 A/)).toBeVisible();
});

it('en Ingresar se busca la institución', async () => {
  open('/ingresar', {
    institutions: Array.from({ length: 12 }, (_, i) => door(`Colegio ${String(i)}`)),
  });
  const box = await screen.findByRole('searchbox');
  expect(screen.getAllByRole('link', { name: /Colegio \d/ })).toHaveLength(6);
  expect(screen.getByText(/Hay 6 más/)).toBeVisible();
  await userEvent.type(box, '11');
  expect(screen.getByRole('link', { name: /Colegio 11/ })).toHaveAttribute(
    'href',
    'https://nexoskill.test/colegio-11',
  );
  await userEvent.clear(box);
  await userEvent.type(box, 'instituto-sur');
  expect(screen.getByRole('button', { name: 'Abrir esa dirección' })).toBeInTheDocument();
  await userEvent.type(box, ' ñ');
  expect(screen.queryByRole('button', { name: 'Abrir esa dirección' })).toBeNull();
  expect(screen.getByText(/Ninguna institución coincide/)).toBeVisible();
});

it('entiende la dirección como la hayan copiado', () => {
  const open = `${location.protocol}//nexoskill.localhost${location.port && `:${location.port}`}/mi-colegio`;
  for (const typed of [
    'mi-colegio',
    ' Mi-Colegio/ ',
    'https://nexoskill.localhost/mi-colegio/cursos?x=1',
    'mi-colegio.nexoskill.localhost:5180',
  ])
    expect(addressFor(typed)).toBe(open);
  for (const typed of [
    '',
    'ab',
    'admin',
    'ingresar',
    'mi colegio',
    'https://otro.test/mi-colegio',
    'otro.test',
  ])
    expect(addressFor(typed)).toBeNull();
});

it('busca sin tildes y en cualquier orden', () => {
  const doors = [door('Colegio San Martín'), door('Nido Ñaña')];
  expect(findDoors(doors, 'MARTIN  colegio')).toHaveLength(1);
  expect(findDoors(doors, 'nana')).toHaveLength(1);
  expect(findDoors(doors, ' ')).toHaveLength(2);
});

it('los planes se ven por mes o por año', async () => {
  const plan = { text: 'Hasta 150 alumnos\nTu marca', featured: false };
  open('/', {
    plans: [
      { ...plan, title: 'Inicial', price: 'S/ 290 al mes', yearly: 'S/ 2,900 al año' },
      {
        ...plan,
        title: 'Profesional',
        price: 'S/ 590 al mes',
        yearly: 'S/ 5,900 al año',
        featured: true,
      },
    ],
    quotes: [{ title: 'Ana Paz', text: 'Muy claro' }],
  });
  expect(await screen.findByText('S/ 290')).toBeVisible();
  expect(screen.getAllByText('Hasta 150 alumnos')).toHaveLength(2);
  await userEvent.click(screen.getByRole('button', { name: 'Anual, 2 meses gratis' }));
  expect(screen.getByText('S/ 2,900')).toBeVisible();
  expect(screen.getByText('Muy claro')).toBeVisible();
});

it('solo promete meses gratis si es así en todos los planes', () => {
  const plan = (price: string, yearly: string | null) => ({
    title: 'x',
    text: null,
    featured: false,
    price,
    yearly,
  });
  expect(freeMonths([plan('S/ 100 al mes', 'S/ 1,000 al año')])).toBe(2);
  expect(freeMonths([plan('S/ 100', 'S/ 1,000'), plan('S/ 200', 'S/ 2,300')])).toBeNull();
  expect(freeMonths([plan('S/ 100', 'S/ 1,150')])).toBeNull();
  expect(freeMonths([plan('Conversemos', 'S/ 1,000')])).toBeNull();
});

it('los artículos llevan al blog dentro del mismo sitio', async () => {
  const post = {
    id: 'p1',
    slug: 'como-empezar',
    title: 'Cómo empezar',
    summary: 'Tres pasos.',
    category: 'Guías',
    image: null,
    published_at: '2027-01-10T12:00:00+00:00',
  };
  history.replaceState(null, '', '/');
  vi.stubGlobal('fetch', (url: string) =>
    Promise.resolve(
      new Response(
        JSON.stringify({
          data: url.includes('como-empezar')
            ? { ...post, body: 'Primero, el temario.' }
            : landing({ posts: [post] }),
        }),
      ),
    ),
  );
  render(<LandingPage />);
  await userEvent.click(await screen.findByRole('link', { name: /Leer artículo/ }));
  expect(await screen.findByText('Primero, el temario.')).toBeVisible();
  expect(location.pathname).toBe('/blog/como-empezar');
  expect(screen.getByRole('navigation', { name: 'Sitio' })).toBeInTheDocument();
});

it('se puede pedir una demostración, y sin permiso no se envía', async () => {
  const sent: unknown[] = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (init?.method !== 'POST')
      return Promise.resolve(new Response(JSON.stringify({ data: landing() })));
    const body = JSON.parse(init.body as string) as { consent: boolean };
    sent.push([url, body]);
    return Promise.resolve(
      body.consent
        ? new Response(null, { status: 204 })
        : new Response(
            JSON.stringify({ message: 'x', errors: { consent: ['Marca esta casilla.'] } }),
            {
              status: 422,
            },
          ),
    );
  });
  history.replaceState(null, '', '/solicitar-demo');
  render(<LandingPage />);
  await userEvent.type(await screen.findByLabelText('Nombre'), 'Ana');
  await userEvent.type(screen.getByLabelText('Correo'), 'ana@ejemplo.test');
  await userEvent.selectOptions(screen.getByLabelText('Tipo de institución'), 'Colegios');
  await userEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
  expect(await screen.findByText('Marca esta casilla.')).toBeVisible();
  await userEvent.click(screen.getByLabelText(/Acepto que usen/));
  await userEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
  expect(await screen.findByText('Listo, recibimos tu mensaje')).toBeVisible();
  expect(sent.at(-1)).toMatchObject([
    '/api/v1/landing/leads',
    { name: 'Ana', kind: 'school', origin: 'DEMO', consent: true },
  ]);
});

it.each([
  ...Object.values(pages).filter((path) => path !== pages.home && path !== pages.status),
  ...SOLUTIONS.map(solutionPath),
])('%s abre con su título', async (path) => {
  open(path, {
    plans: [
      { title: 'Uno', price: 'S/ 1', yearly: null, text: 'Hasta 5 alumnos', featured: false },
    ],
    terms: '# Primero\n\nSe cumple.',
    privacy: 'Se cuida.',
    ready: ['trial', 'teachers'],
  });
  expect(await screen.findByRole('heading', { level: 1 })).toBeVisible();
  expect(screen.queryByText('Esta página no existe')).toBeNull();
  // El título cambia justo después de pintarse la página
  await waitFor(() => expect(document.title).toBe(`${headOf(path, landing()).title} · NexoSkill`));
});

it.each(['/precios', '/terminos', '/prueba', '/soluciones/bancos'])(
  '%s no se ofrece si no tiene nada que mostrar',
  async (path) => {
    open(path);
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/no existe/i);
  },
);

it('la tabla de planes sale de lo que se escribió en cada uno', () => {
  const plan = (title: string, text: string) => ({
    title,
    text,
    price: 'x',
    yearly: null,
    featured: false,
  });
  expect(
    comparePlans([
      plan('Inicial', 'Hasta 150 alumnos\nTu marca'),
      plan('Pro', 'Todo lo de Inicial\nHasta 600 alumnos\nCobros'),
    ]),
  ).toEqual([
    { name: 'Alumnos', cells: ['Hasta 150', 'Hasta 600'] },
    { name: 'Tu marca', cells: [true, true] },
    { name: 'Cobros', cells: [false, true] },
  ]);
});

it('usa los datos que ya trae la página, sin pedirlos', async () => {
  const data = document.createElement('script');
  data.type = 'application/json';
  data.id = 'site-data';
  data.textContent = JSON.stringify(landing({ title: 'Ya vino' }));
  document.head.append(data);
  const asked = vi.fn();
  vi.stubGlobal('fetch', asked);
  history.replaceState(null, '', '/');
  render(<LandingPage />);
  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Ya vino');
  expect(asked).not.toHaveBeenCalled();
  data.remove();
});

it('el código del certificado se entiende escrito de cualquier forma, y si no existe lo dice', async () => {
  open('/comprobar-certificado');
  const box = await screen.findByLabelText('Código');
  await userEvent.type(box, 'abc');
  await userEvent.click(screen.getByRole('button', { name: 'Comprobar' }));
  expect(screen.getByText(/Son tres grupos/)).toBeVisible();
  const asked: string[] = [];
  vi.stubGlobal('fetch', (url: string) => {
    asked.push(url);
    return Promise.resolve(
      new Response(
        JSON.stringify({
          code: 'certificate_unknown',
          message: 'No hay ningún certificado con ese código.',
        }),
        {
          status: 404,
        },
      ),
    );
  });
  await userEvent.clear(box);
  await userEvent.type(box, 'abcd 2345efgh');
  await userEvent.click(screen.getByRole('button', { name: 'Comprobar' }));
  expect(await screen.findByText(/No hay ningún certificado/)).toBeVisible();
  expect(asked).toEqual(['/api/v1/landing/certificates/ABCD-2345-EFGH']);
});
