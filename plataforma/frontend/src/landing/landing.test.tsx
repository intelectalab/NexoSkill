import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';

import { addressFor } from './address';
import type { Door, Landing } from './api';
import { LandingPage } from './LandingPage';
import { findDoors } from './search';

const door = (name: string): Door => ({
  name,
  url: `https://nexoskill.test/${name.toLowerCase().replace(/\W+/g, '-')}`,
  level: 'SCHOOL',
  brand_color: '#0b6f5a',
  logo: null,
});
const landing = (more: Partial<Landing> = {}): Landing => ({
  title: 'Bienvenidos',
  subtitle: null,
  notice: null,
  features_title: null,
  features: [],
  contact_email: null,
  contact_phone: null,
  plans: [],
  questions: [],
  quotes: [],
  form: false,
  posts: [],
  image: null,
  institutions: [door('Colegio San Martín'), door('Nido Sol')],
  ...more,
});
const serve = (data: Landing) =>
  vi.stubGlobal('fetch', () => Promise.resolve(new Response(JSON.stringify({ data }))));

// jsdom no desplaza
beforeAll(() => {
  Element.prototype.scrollIntoView = () => undefined;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('lleva a cada institución', async () => {
  serve(landing({ notice: 'Matrícula abierta', contact_phone: '+51 (1) 234-567' }));
  render(<LandingPage />);
  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Bienvenidos');
  expect(screen.getByRole('link', { name: /Nido Sol/ })).toHaveAttribute(
    'href',
    'https://nexoskill.test/nido-sol',
  );
  expect(screen.getByText('Matrícula abierta')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /234-567/ })).toHaveAttribute('href', 'tel:+511234567');
});

it('con muchas instituciones se busca en la misma página', async () => {
  serve(
    landing({ institutions: Array.from({ length: 12 }, (_, i) => door(`Colegio ${String(i)}`)) }),
  );
  render(<LandingPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Iniciar sesión' }));
  expect(screen.getByRole('searchbox')).toHaveFocus();
  expect(screen.getAllByRole('link', { name: /Colegio/ })).toHaveLength(6);
  expect(screen.getByText(/Hay 6 más/)).toBeVisible();
  await userEvent.type(screen.getByRole('searchbox'), '11');
  expect(screen.getAllByRole('link', { name: /Colegio/ })).toHaveLength(1);
  expect(screen.getByRole('link', { name: /Colegio 11/ })).toHaveAttribute(
    'href',
    'https://nexoskill.test/colegio-11',
  );
});

it('la que no figura entra con su dirección', async () => {
  serve(landing());
  render(<LandingPage />);
  await userEvent.type(await screen.findByRole('searchbox'), 'instituto-sur');
  expect(screen.getByRole('button', { name: 'Abrir esa dirección' })).toBeInTheDocument();
  await userEvent.type(screen.getByRole('searchbox'), ' ñ');
  expect(screen.queryByRole('button', { name: 'Abrir esa dirección' })).toBeNull();
  expect(screen.getByText(/Ninguna institución coincide/)).toBeVisible();
});

it('el ejercicio de la portada se corrige y dice por qué', async () => {
  serve(landing());
  render(<LandingPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Marca 3 de 8' }));
  expect(screen.getByText(/Más allá/)).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Marca 6 de 8' }));
  expect(screen.getByText(/¡Bien!/)).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Lenguaje' }));
  await userEvent.click(screen.getByRole('button', { name: 'subió' }));
  expect(screen.getByText(/está bien escrita/)).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'camion' }));
  expect(screen.getByRole('button', { name: 'camión' })).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Kinder' }));
  await userEvent.click(screen.getByRole('button', { name: '5' }));
  expect(screen.getByText(/Son cinco/)).toBeVisible();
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

it('muestra planes, preguntas, opiniones y artículos solo si hay', async () => {
  serve(landing());
  const { unmount } = render(<LandingPage />);
  await screen.findByRole('heading', { level: 1 });
  for (const name of [
    'Planes',
    'Preguntas frecuentes',
    'Últimos artículos',
    'Pide una demostración',
  ])
    expect(screen.queryByRole('heading', { name })).toBeNull();
  unmount();
  serve(
    landing({
      plans: [{ title: 'Básico', price: 'S/ 99 al mes', text: null }],
      questions: [{ title: '¿Hay prueba?', text: 'Sí, de un mes.' }],
      quotes: [{ title: 'Ana Paz', text: 'Muy claro' }],
      posts: [
        {
          id: 'p1',
          slug: 'como-empezar',
          title: 'Cómo empezar',
          summary: 'Tres pasos.',
          category: 'Guías',
          image: null,
          published_at: '2027-01-10T12:00:00+00:00',
        },
      ],
    }),
  );
  render(<LandingPage />);
  expect(await screen.findByText('S/ 99 al mes')).toBeVisible();
  expect(screen.getByText('¿Hay prueba?')).toBeVisible();
  expect(screen.getByText('«Muy claro»')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Cómo empezar' })).toHaveAttribute(
    'href',
    '/blog/como-empezar',
  );
});

it('se puede pedir una demostración, y sin permiso no se envía', async () => {
  const sent: unknown[] = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (init?.method !== 'POST')
      return Promise.resolve(new Response(JSON.stringify({ data: landing({ form: true }) })));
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
  render(<LandingPage />);
  await userEvent.type(await screen.findByLabelText('Nombre'), 'Ana');
  await userEvent.type(screen.getByLabelText('Correo'), 'ana@ejemplo.test');
  await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  expect(await screen.findByText('Marca esta casilla.')).toBeVisible();
  await userEvent.click(screen.getByLabelText(/Acepto que usen/));
  await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  expect(await screen.findByText('Listo, recibimos tu mensaje')).toBeVisible();
  expect(sent.at(-1)).toMatchObject(['/api/v1/landing/leads', { name: 'Ana', consent: true }]);
});
