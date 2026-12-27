import { existsSync, readFileSync } from 'node:fs';

import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Child } from '../family/api';
import { HomeGames } from '../family/HomeGames';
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
    'POST /learn/games/time': () => json({ data: { limit: 20, minutes: 1, over: false } }),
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
  await userEvent.click(screen.getByRole('button', { name: 'Soy familia o maestra' }));
  expect(screen.getByLabelText('Contraseña')).toBeInTheDocument();
  cleanup();

  history.replaceState(null, '', '/aula#abc');
  routes['POST /session/classroom'] = () =>
    json({ code: 'DOOR_EXPIRED', message: 'Ese código ya venció. Pide otro.' }, 410);
  render(<InstitutionPage />);
  expect(await screen.findByText('Ese código ya venció. Pide otro.')).toBeInTheDocument();
});

it('los seis números de la maestra abren el aula en un equipo sin autorizar', async () => {
  routes['GET /institution'] = () =>
    json({ data: { name: 'Jardín', brand_color: '#0b6f5a', level: 'KINDER', logo: null } });
  routes['GET /session/classroom'] = () => json({ data: null });
  routes['POST /session/classroom'] = () => json({ data: faces });
  render(<InstitutionPage />);
  const code = await screen.findByLabelText('Código de la maestra');
  await userEvent.type(code, '48a2 91');
  expect(screen.getByRole('button', { name: 'Abrir el aula' })).toBeDisabled();
  await userEvent.type(code, '3');
  await userEvent.click(screen.getByRole('button', { name: 'Abrir el aula' }));
  expect(await screen.findByRole('heading', { name: '¿Quién eres?' })).toBeInTheDocument();
  expect(sent('POST /session/classroom')).toEqual([{ code: '482913' }]);
  // Desde los dibujos se cambia de aula con otro código
  await userEvent.click(screen.getByRole('button', { name: 'Soy la maestra: cambiar de aula' }));
  expect(screen.getByLabelText('Código de la maestra')).toBeInTheDocument();
});

it('la tarjeta de un niño lo lleva a su espacio; si no abre, lo dice', async () => {
  history.replaceState(null, '', '/aula#tarjeta-m-xyz');
  routes['POST /session/card'] = () => json({ data: mateo });
  render(<InstitutionPage />);
  expect(await screen.findByRole('heading', { name: '¡Hola, Mateo!' })).toBeInTheDocument();
  expect(sent('POST /session/card')).toEqual([{ card: 'm-xyz' }]);
  expect(location.hash).toBe('');
  cleanup();

  history.replaceState(null, '', '/aula#tarjeta-m-xyz');
  routes['POST /session/card'] = () =>
    json({ code: 'DOOR_CLOSED', message: 'Esta tablet no está abierta.' }, 410);
  render(<InstitutionPage />);
  expect(await screen.findByText('Esta tablet no está abierta.')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Esta tarjeta no abrió' })).toBeInTheDocument();
});

it('las tarjetas se imprimen, y la que se perdió se cambia', async () => {
  const card = { id: 'm', name: 'Mateo Ríos', drawing: 'cat', qr: '<svg></svg>' };
  routes['GET /classrooms/g/cards'] = () => json({ data: [card] });
  routes['POST /classrooms/g/cards/m'] = () => json({ data: [card] });
  const print = vi.fn();
  vi.stubGlobal('print', print);
  // Quien administra llega desde «Aulas», y la docente desde «Mis aulas»
  history.replaceState(null, '', '/aulas/g');
  routes['GET /session'] = () =>
    json({ data: { ...mateo, child: false, role: 'COORDINATOR', permissions: null } });
  routes['GET /institution'] = () =>
    json({ data: { name: 'Jardín', brand_color: '#0b6f5a', level: 'KINDER', logo: null } });
  render(<InstitutionPage />);
  expect(await screen.findByRole('img', { name: 'Código de Mateo Ríos' })).toBeInTheDocument();
  expect(location.pathname).toBe('/aulas/g');
  await userEvent.click(screen.getByRole('button', { name: 'Imprimir' }));
  expect(print).toHaveBeenCalledOnce();
  await userEvent.click(screen.getByRole('button', { name: 'Cambiar tarjeta: Mateo Ríos' }));
  await userEvent.click(screen.getByRole('button', { name: 'Sí, cambiarla' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(sent('POST /classrooms/g/cards/m')).toHaveLength(1);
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

it('el jardín abre con su paisaje, sin nombres de niños; «con mamá o papá» lleva a jugar en casa', async () => {
  routes['GET /institution'] = () =>
    json({ data: { name: 'Jardín Uno', brand_color: '#0b6f5a', level: 'KINDER', logo: null } });
  routes['GET /session/classroom'] = () => json({ data: null });
  render(<InstitutionPage />);
  expect(await screen.findByText('Pide a tu maestra que abra esta tablet.')).toBeInTheDocument();
  expect(screen.queryByText('Mateo')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Con mamá o papá' }));
  expect(screen.getByLabelText('Contraseña')).toBeInTheDocument();
  expect(location.pathname).toBe('/tareas');
});

it('al llegar al máximo del día el colibrí tiene sueño, pero termina lo que estaba haciendo', async () => {
  routes['GET /session'] = () => json({ data: mateo });
  routes['POST /learn/games/time'] = () => json({ data: { limit: 20, minutes: 20, over: true } });
  history.replaceState(null, '', '/jugar/num/1');
  render(<InstitutionPage />);
  expect(await screen.findByRole('heading', { name: /^¿Cuánt/ })).toBeInTheDocument();
  await waitFor(() => expect(sent('POST /learn/games/time')).toHaveLength(1));
  await userEvent.click(screen.getByRole('button', { name: 'Salir del juego' }));
  expect(
    await screen.findByRole('heading', { name: 'El colibrí tiene sueño' }),
  ).toBeInTheDocument();
  expect(screen.getByText(/Jugaste 20 minutos hoy/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Soy papá, mamá o docente' }));
  expect(await screen.findByRole('heading', { name: '¿Quién eres?' })).toBeInTheDocument();
});

it('la docente asigna un juego a su aula, ve quién falta y lo quita', async () => {
  const task = { id: 't', world: 'num', stop: 1, due_on: '2026-12-29', children: 2 };
  const room = (...tasks: object[]) => json({ data: { age_group: 0, today: '2026-12-26', tasks } });
  routes['GET /classrooms'] = () =>
    json({ data: [{ id: 'g', name: 'Sala Amarilla', open: null }] });
  routes['GET /classrooms/g/games'] = () => room();
  routes['POST /classrooms/g/games'] = () => room({ ...task, missing: ['Luz Vega'] });
  routes['DELETE /classrooms/g/games/t'] = () => room();
  render(<Classrooms />);
  await userEvent.click(await screen.findByRole('button', { name: /^Juegos de hoy/ }));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.click(await dialog.findByRole('button', { name: 'Asignar un juego' }));
  await userEvent.selectOptions(dialog.getByLabelText('Mundo'), 'Letras');
  await userEvent.selectOptions(dialog.getByLabelText('Juego'), '2. Trazar vocales');
  await userEvent.click(dialog.getByRole('button', { name: 'Asignar' }));
  // Tres días más, contados desde el día de la institución
  expect(sent('POST /classrooms/g/games')).toEqual([
    { world: 'let', stop: 2, due_on: '2026-12-29' },
  ]);
  expect(await dialog.findByText('Números: Contar')).toBeInTheDocument();
  expect(dialog.getByText('1 de 2 lo terminaron')).toBeInTheDocument();
  expect(dialog.getByText('Luz Vega')).toBeInTheDocument();
  await userEvent.click(dialog.getByRole('button', { name: 'Quitar: Números: Contar' }));
  await userEvent.click(dialog.getByRole('button', { name: 'Sí, quitar' }));
  expect(await dialog.findByText('Todavía no asignaste juegos.')).toBeInTheDocument();
});

it('la familia ve lo que pidió su maestra y cambia el tiempo máximo', async () => {
  const play = (limit: number) =>
    json({
      data: {
        age_group: 0,
        today: [{ world: 'num', stop: 1, due_on: '2026-12-29', done: true }],
        time: { limit, minutes: 1, over: false },
        choices: [10, 20, 30, 45],
      },
    });
  routes['GET /family/m/games'] = () => play(20);
  routes['PUT /family/m/games/limit'] = () => play(30);
  render(
    <HomeGames
      child={{ id: 'm', first_name: 'Mateo', last_name: 'Ríos', relationship: 'MADRE' } as Child}
    />,
  );
  expect(await screen.findByText('Números: Contar')).toBeInTheDocument();
  expect(screen.getByText('Hecho')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '20 min' })).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(screen.getByRole('button', { name: '30 min' }));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: '30 min' })).toHaveAttribute('aria-pressed', 'true'),
  );
  // Antes de abrirlo dice que su cuenta se cierra en este equipo
  await userEvent.click(screen.getByRole('button', { name: 'Abrir el espacio de Mateo' }));
  expect(screen.getByText(/tendrás que escribir tu contraseña/)).toBeInTheDocument();
});

it('la tarea se escucha y se avisa con un toque; el muro muestra fotos y recibe la del niño', async () => {
  let done = false;
  let posts: object[] = [];
  const item = (type: string, title: string, more: object) => () =>
    json({ data: { id: 'x', level: 'KINDER', type, title, completion: 'SUBMIT', ...more } });
  routes['GET /session'] = () => json({ data: mateo });
  routes['GET /learn/courses/c/items/t'] = () =>
    item('TASK', 'Trae una hoja', { done, content: { text: 'Busca una hoja seca.' } })();
  routes['POST /learn/courses/c/tasks/t/home'] = () => {
    done = true;
    return new Response(null, { status: 204 });
  };
  history.replaceState(null, '', '/cursos/c/t');
  const first = render(<InstitutionPage />);
  expect(await screen.findByText('Busca una hoja seca.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '¡Ya lo hice!' }));
  await waitFor(() => expect(location.pathname).toBe('/cursos/c'));
  first.unmount();
  history.replaceState(null, '', '/cursos/c/t');
  const again = render(<InstitutionPage />);
  expect(await screen.findByText('Ya lo hiciste')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '¡Ya lo hice!' })).not.toBeInTheDocument();
  again.unmount();

  routes['GET /learn/courses/c/items/m'] = item('WALL', 'Mi mascota', {
    done: false,
    content: { text: '', review: true },
  });
  routes['GET /courses/c/wall/m'] = () =>
    json({ data: { text: '', review: true, open: true, staff: false, more: false, posts } });
  routes['POST /courses/c/wall/m/files'] = () =>
    json({ data: { id: 'f', name: 'p.png', size: 1, mime: 'image/png', status: 'CLEAN' } });
  routes['POST /courses/c/wall/m'] = () => {
    posts = [
      {
        id: 'p',
        body: '',
        author: { name: 'Mateo Ríos', staff: false, me: true },
        at: '2026-12-26T10:00:00Z',
        pending: true,
        files: [{ id: 'f', name: 'p.png', size: 1, mime: 'image/png', url: '/foto' }],
        likes: 0,
        liked: false,
        can_delete: true,
      },
    ];
    return new Response(null, { status: 204 });
  };
  history.replaceState(null, '', '/cursos/c/m');
  render(<InstitutionPage />);
  const picker = await screen.findByLabelText('Poner una foto', { selector: 'input' });
  await userEvent.upload(picker, new File(['x'], 'p.png', { type: 'image/png' }));
  expect(await screen.findByAltText('Foto de Mateo')).toBeInTheDocument();
  expect(screen.getByText('Tu maestra todavía no la mira.')).toBeInTheDocument();
  expect(sent('POST /courses/c/wall/m')).toMatchObject([{ body: '', file_ids: ['f'] }]);
});
