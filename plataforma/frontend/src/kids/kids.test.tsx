import { existsSync, readFileSync } from 'node:fs';

import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { InstitutionPage } from '../institution/InstitutionPage';
import { drawing } from '../questions/board/catalog';
import { ChildContext } from '../theme/child';
import { RichText } from '../ui/RichText';
import { Classrooms } from './Classrooms';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let routes: Record<string, () => Response>;
let spoken: string[];
const calls: { key: string; body: unknown }[] = [];
const sent = (key: string) => calls.filter((c) => c.key === key).map((c) => c.body);

const faces = { name: 'Los Colibríes', children: [{ name: 'Mateo', drawing: 'cat' }] };
const mateo = {
  id: 'm',
  first_name: 'Mateo',
  last_name: 'Ríos',
  email: null,
  role: 'STUDENT',
  min_password: 8,
  child: true,
  drawing: 'cat',
};
const item = (id: string, title: string, more: object = {}) => ({
  id,
  title,
  type: 'ACTIVITY',
  required: true,
  completion: 'SUBMIT',
  done: false,
  lock: null,
  text: null,
  stars: { got: 0, of: 3 },
  ...more,
});

beforeEach(() => {
  calls.length = 0;
  spoken = [];
  history.replaceState(null, '', '/');
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal(
    'SpeechSynthesisUtterance',
    class {
      constructor(readonly text: string) {}
    },
  );
  vi.stubGlobal('speechSynthesis', {
    cancel: () => undefined,
    speak: ({ text }: { text: string }) => spoken.push(text),
  });
  vi.stubGlobal('scrollTo', () => undefined);
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').split('?')[0] ?? ''}`;
    calls.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body });
    const route = routes[key];
    return route ? Promise.resolve(route()) : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
  routes = {
    // También en un colegio con su salón de kinder
    'GET /institution': () =>
      json({ data: { name: 'Colegio Uno', brand_color: '#0b6f5a', level: 'SCHOOL', logo: null } }),
    'GET /session': () => json({ data: null }),
    'GET /session/classroom': () => json({ data: faces }),
    'POST /session/drawing': () => json({ data: mateo }),
    'DELETE /session': () => new Response(null, { status: 204 }),
    'GET /learn/courses/spoken': () => json([{ id: 'n', text: 'Mañana trae una hoja seca' }]),
    'GET /learn/games': () =>
      json({
        data: { age_group: 0, room: 'Los Colibríes', results: [], stickers: [], today: [] },
      }),
    'GET /learn/courses': () =>
      json({
        data: [{ id: 'c1', title: 'Números', drawing: 'cat', world: 4, stars: { got: 2, of: 7 } }],
      }),
    'GET /learn/courses/c1': () =>
      json({
        data: {
          id: 'c1',
          title: 'Números',
          level: 'KINDER',
          sections: [
            {
              id: 's',
              title: 'Unidad 1',
              items: [
                item('a', 'Contar', { done: true, stars: { got: 2, of: 3 } }),
                item('b', 'Sumar'),
                item('c', 'Restar', { lock: { reason: 'AFTER', item: 'Sumar' } }),
              ],
            },
          ],
        },
      }),
  };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('un niño toca su dibujo, elige una clase y al salir vuelven los dibujos', async () => {
  render(<InstitutionPage />);
  await userEvent.click(await screen.findByRole('button', { name: /^Mateo/ }));
  expect(sent('POST /session/drawing')).toEqual([{ drawing: 'cat' }]);

  expect(await screen.findByRole('heading', { name: '¡Hola, Mateo!' })).toBeInTheDocument();
  expect(document.documentElement.dataset.level).toBe('KINDER');
  expect(spoken).toContain('¡Hola, Mateo! ¿A qué jugamos hoy?');
  // Nada que lo saque de sus juegos
  expect(screen.queryByRole('link')).not.toBeInTheDocument();

  const world = await screen.findByRole('button', { name: /Números/ });
  expect(world.className).toContain('kid-ani');
  expect(screen.getByText('2 estrellas')).toBeInTheDocument();
  await userEvent.click(world);

  expect(await screen.findByRole('button', { name: /^Sumar/ })).toHaveTextContent('Sigue este');
  expect(screen.getByRole('img', { name: '2 de 3 estrellas' })).toBeInTheDocument();
  // Lo cerrado dice por qué y no se abre
  await userEvent.click(screen.getByRole('button', { name: /^Restar/ }));
  expect(spoken.at(-1)).toBe('Primero termina: Sumar');
  expect(location.pathname).toBe('/cursos/c1');

  await userEvent.click(screen.getByRole('button', { name: 'Salir' }));
  await userEvent.click(screen.getByRole('button', { name: 'Sí, salir' }));
  expect(await screen.findByRole('heading', { name: '¿Quién eres?' })).toBeInTheDocument();
  expect(location.pathname).toBe('/');
});

it('si la sesión se cerró, vuelve sola al ingreso', async () => {
  routes['GET /session'] = () => json({ data: mateo });
  routes['GET /learn/courses'] = () => json({ code: 'UNAUTHENTICATED', message: 'x' }, 401);
  routes['GET /session/classroom'] = () => json({ data: null });
  render(<InstitutionPage />);
  expect(await screen.findByLabelText('Contraseña')).toBeInTheDocument();
});

it('el código autoriza el equipo y no queda en la dirección; vencido, lo dice', async () => {
  history.replaceState(null, '', '/aula#abc');
  routes['POST /session/classroom'] = () => json({ data: faces });
  render(<InstitutionPage />);
  expect(await screen.findByRole('heading', { name: '¿Quién eres?' })).toBeInTheDocument();
  expect(sent('POST /session/classroom')).toEqual([{ code: 'abc' }]);
  expect(location.pathname + location.hash).toBe('/');
  await userEvent.click(screen.getByRole('button', { name: 'Soy adulto' }));
  expect(screen.getByLabelText('Contraseña')).toBeInTheDocument();
  cleanup();

  history.replaceState(null, '', '/aula#abc');
  routes['POST /session/classroom'] = () =>
    json({ code: 'DOOR_EXPIRED', message: 'Ese código ya venció. Pide otro.' }, 410);
  render(<InstitutionPage />);
  expect(await screen.findByText('Ese código ya venció. Pide otro.')).toBeInTheDocument();
});

it('la docente abre el ingreso, cambia un dibujo y lo cierra', async () => {
  const door = { closes_at: '2026-12-23T04:59:59Z', devices: 0 };
  const child = { id: 'm', name: 'Mateo Ríos', drawing: 'cat', problem: 'AUTHORIZATION' };
  routes['GET /classrooms'] = () =>
    json({ data: [{ id: 'g', name: 'Los Colibríes', open: null }] });
  routes['GET /classrooms/g'] = () => json({ data: { open: null, children: [child] } });
  routes['POST /classrooms/g/door'] = () =>
    json({ data: { link: 'http://x/aula#abc', qr: '<svg/>', minutes: 10, open: door } });
  routes['PUT /classrooms/g/drawings'] = () =>
    json({ data: { open: door, children: [{ ...child, drawing: 'dog' }] } });
  routes['DELETE /classrooms/g/door'] = () => new Response(null, { status: 204 });
  render(<Classrooms />);

  await userEvent.click(await screen.findByRole('button', { name: /Preparar el ingreso/ }));
  const dialog = () => within(screen.getByRole('dialog'));
  expect(await dialog().findByText(/Falta la autorización de su familia/)).toBeInTheDocument();
  await userEvent.click(dialog().getByRole('button', { name: 'Mostrar código' }));
  expect(await dialog().findByAltText(/Código QR/)).toBeInTheDocument();

  await userEvent.click(dialog().getByRole('button', { name: /Cambiar el dibujo de Mateo/ }));
  expect(dialog().getByRole('button', { name: 'Gato' })).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(dialog().getByRole('button', { name: 'Perro' }));
  expect(await dialog().findByRole('button', { name: /Ahora: Perro/ })).toBeInTheDocument();
  expect(sent('PUT /classrooms/g/drawings')).toEqual([{ student_id: 'm', drawing: 'dog' }]);

  await userEvent.click(dialog().getByRole('button', { name: 'Cerrar el ingreso' }));
  await userEvent.click(dialog().getByRole('button', { name: 'Sí, cerrar' }));
  expect(await dialog().findByText('Cerrado')).toBeInTheDocument();
});

it('en la pantalla de los niños un enlace es solo texto', () => {
  render(
    <ChildContext value={true}>
      <RichText text="Mira [esto](https://ejemplo.test)" />
    </ChildContext>,
  );
  expect(screen.getByText(/Mira/)).toHaveTextContent('Mira esto');
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
});

// Solo donde está el servidor junto al frontend: en el contenedor de desarrollo no
const DOORS = '../app/Modules/Identity/Infrastructure/ClassroomDoors.php';
it.skipIf(!existsSync(DOORS))('los dibujos que reparte el servidor existen', () => {
  const list = /DRAWINGS = \[([^\]]+)\]/.exec(readFileSync(DOORS, 'utf8'))?.[1] ?? '';
  const codes = [...list.matchAll(/'([a-z-]+)'/g)].map((m) => m[1] ?? '');
  expect(codes.length).toBeGreaterThan(40);
  codes.forEach((code) => expect(drawing(code).url, code).toBeDefined());
});

it('mira las láminas una por una, y se las leen', async () => {
  const slide = (drawing: string, text: string | null) => ({
    background: 'white',
    image: null,
    elements: [{ type: 'drawing', drawing, x: 50, y: 50, size: 30, turn: 0 }],
    text,
  });
  routes['GET /session'] = () => json({ data: mateo });
  routes['GET /learn/courses/g/items/i'] = () =>
    json({
      data: {
        ...item('i', 'Animales', { type: 'SLIDES', completion: 'VIEW', done: true }),
        level: 'KINDER',
        content: { slides: [slide('cat', null), slide('dog', 'Dice guau')] },
      },
    });
  history.replaceState(null, '', '/cursos/g/i');
  render(<InstitutionPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Sigue' }));
  expect(screen.getByText('Dice guau')).toBeInTheDocument();
  expect(spoken).toEqual(['Animales. Gato.', 'Dice guau.']);
});
