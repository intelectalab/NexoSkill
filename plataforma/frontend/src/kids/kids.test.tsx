import { existsSync, readFileSync } from 'node:fs';

import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Child } from '../family/api';
import { HomeGames } from '../family/HomeGames';
import { HomePhotos } from '../family/HomePhotos';
import { InstitutionPage } from '../institution/InstitutionPage';
import { drawing } from '../questions/board/catalog';
import { ChildContext } from '../theme/child';
import { RichText } from '../ui/RichText';
import { cardIn } from './CardReader';
import { Classrooms } from './Classrooms';
import { KidWays } from './KidWays';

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
  await waitFor(() => expect(spoken).toContain('¡Hola, Mateo! ¿A qué jugamos hoy?'));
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

  await userEvent.click(dialog().getByRole('button', { name: /Cambiar el ingreso de Mateo/ }));
  expect(dialog().getByRole('button', { name: 'Gato' })).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(dialog().getByRole('button', { name: 'Perro' }));
  expect(await dialog().findByRole('button', { name: /Su dibujo: Perro/ })).toBeInTheDocument();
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

it('con dibujos secretos toca el suyo y después sus dos; si no son, prueba otra vez', async () => {
  routes['GET /session/classroom'] = () => json({ data: { ...faces, ways: ['SECRET', 'CARD'] } });
  routes['POST /session/drawing'] = () =>
    json({ code: 'SECRET_WRONG', message: 'Casi. Prueba otra vez.' }, 422);
  render(<InstitutionPage />);
  await userEvent.click(await screen.findByRole('button', { name: /Mateo/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Sol' }));
  expect(screen.getByText('1 de 2 elegidos')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Luna' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Casi');
  expect(screen.getByText('0 de 2 elegidos')).toBeInTheDocument();
  routes['POST /session/drawing'] = () => json({ data: mateo });
  await userEvent.click(screen.getByRole('button', { name: 'Luna' }));
  await userEvent.click(screen.getByRole('button', { name: 'Sol' }));
  await waitFor(() =>
    expect(sent('POST /session/drawing')).toEqual([
      { drawing: 'cat', secret: ['sun', 'moon'] },
      { drawing: 'cat', secret: ['moon', 'sun'] },
    ]),
  );
});

it('la tarjeta se muestra a la cámara; si el navegador no lee códigos, dice qué hacer', async () => {
  routes['GET /session/classroom'] = () => json({ data: { ...faces, ways: ['FACES', 'CARD'] } });
  routes['POST /session/card'] = () => json({ data: mateo });
  render(<InstitutionPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Mostrar mi tarjeta' }));
  expect(screen.getByRole('heading', { name: 'Muestra tu tarjeta' })).toBeInTheDocument();
  expect(screen.getByText(/Pide a tu maestra que la lea/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Tocar mi dibujo' }));

  const stop = vi.fn();
  const camera = { getUserMedia: () => Promise.resolve({ getTracks: () => [{ stop }] }) };
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: camera });
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      detect = () => Promise.resolve([{ rawValue: 'https://x.test/aula#tarjeta-abc' }]);
    },
  );
  await userEvent.click(screen.getByRole('button', { name: 'Mostrar mi tarjeta' }));
  await waitFor(() => expect(sent('POST /session/card')).toEqual([{ card: 'abc' }]));
  await waitFor(() => expect(stop).toHaveBeenCalled());
  Reflect.deleteProperty(navigator, 'mediaDevices');
  expect(cardIn('https://otro.test/pagar?x=1')).toBeNull();
});

it('el enlace de la casa hace que el equipo recuerde al niño, hasta que lo olvidan', async () => {
  history.replaceState(null, '', '/hola#abc');
  routes['GET /institution'] = () =>
    json({
      data: {
        name: 'Jardín',
        brand_color: '#0b6f5a',
        level: 'KINDER',
        logo: null,
        kid_doors: ['REMEMBERED'],
      },
    });
  routes['GET /session/classroom'] = () => json({ data: null });
  routes['POST /session/device'] = () => json({ data: { name: 'Mateo', drawing: 'cat' } });
  routes['DELETE /session/device'] = () => new Response(null, { status: 204 });
  render(<InstitutionPage />);
  expect(await screen.findByRole('heading', { name: /Mateo/ })).toBeInTheDocument();
  expect(location.hash).toBe('');
  expect(sent('POST /session/device')).toEqual([{ link: 'abc' }]);
  // La institución no abre la entrada con la cuenta de la familia
  expect(screen.queryByRole('button', { name: 'Con mamá o papá' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Este equipo no es de Mateo' }));
  await userEvent.click(screen.getByRole('button', { name: 'Sí, olvidarlo' }));
  expect(await screen.findByRole('heading', { name: '¡Hola!' })).toBeInTheDocument();
  cleanup();

  routes['GET /session/device'] = () => json({ data: { name: 'Mateo', drawing: null } });
  routes['POST /session/device/enter'] = () => json({ data: { ...mateo, entrance: 'HOME' } });
  render(<InstitutionPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Entrar' }));
  await waitFor(() => expect(sent('POST /session/device/enter')).toHaveLength(1));
});

it('un enlace de la casa ya usado lo dice', async () => {
  history.replaceState(null, '', '/hola#vieja');
  routes['POST /session/device'] = () =>
    json({ code: 'DEVICE_EXPIRED', message: 'Este enlace ya se usó o venció.' }, 410);
  render(<InstitutionPage />);
  expect(await screen.findByText(/ya se usó o venció/)).toBeInTheDocument();
});

it('la docente ve los dibujos secretos y crea el enlace para la casa', async () => {
  const child = {
    id: 'm',
    name: 'Mateo Ríos',
    drawing: 'cat',
    problem: null,
    secret: ['sun', 'moon'],
    devices: 1,
  };
  const room = (over = {}) =>
    json({
      data: { open: null, ways: ['SECRET', 'REMEMBERED'], children: [{ ...child, ...over }] },
    });
  routes['GET /classrooms'] = () =>
    json({ data: [{ id: 'g', name: 'Los Colibríes', open: null }] });
  routes['GET /classrooms/g'] = () => room();
  routes['POST /classrooms/g/secrets/m'] = () => room({ secret: ['fish', 'apple'] });
  routes['POST /classrooms/g/devices/m'] = () =>
    json({ data: { link: 'http://x/hola#zz', hours: 48 } });
  routes['DELETE /classrooms/g/devices/m'] = () => room({ devices: 0 });
  render(<Classrooms />);
  await userEvent.click(await screen.findByRole('button', { name: /Preparar el ingreso/ }));
  await userEvent.click(await screen.findByRole('button', { name: /Cambiar el ingreso de Mateo/ }));
  expect(screen.getByText('Primero sol, después luna.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Darle otros dos' }));
  expect(await screen.findByText('Primero pez, después manzana.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Crear el enlace' }));
  expect(await screen.findByRole('link', { name: 'Enviar por WhatsApp' })).toHaveAttribute(
    'href',
    expect.stringContaining(encodeURIComponent('http://x/hola#zz')),
  );
  await userEvent.click(screen.getByRole('button', { name: 'Olvidar sus equipos' }));
  await userEvent.click(screen.getByRole('button', { name: 'Sí, olvidarlos' }));
  expect(await screen.findByText(/Ningún equipo/)).toBeInTheDocument();
});

it('quien administra elige cómo entran los niños, y siempre queda una forma', async () => {
  const saved = vi.fn();
  routes['PUT /institution/kid-doors'] = () => json({ data: ['FACES', 'SECRET'] });
  const { rerender } = render(<KidWays always saved={['FACES']} onSaved={saved} />);
  expect(await screen.findByRole('checkbox', { name: /Tocar su dibujo/ })).toBeDisabled();
  await userEvent.click(screen.getByRole('checkbox', { name: /Dibujos secretos/ }));
  expect(sent('PUT /institution/kid-doors')).toEqual([{ ways: ['FACES', 'SECRET'] }]);
  await waitFor(() => expect(saved).toHaveBeenCalledWith(['FACES', 'SECRET']));
  rerender(<KidWays always saved={['FACES', 'SECRET']} onSaved={saved} />);
  expect(screen.getByText(/puede entrar sin sus dibujos secretos/)).toBeInTheDocument();
});

it('la familia ve qué equipos recuerdan a su hijo y olvida uno', async () => {
  const device = { id: 'd', since: '2026-12-26T10:00:00-05:00', last: null };
  routes['GET /family/m/games'] = () =>
    json({
      data: {
        age_group: 0,
        today: [],
        time: { limit: 20, minutes: 0, over: false },
        choices: [20],
      },
    });
  routes['GET /family/m/devices'] = () => json({ data: { home: false, devices: [device] } });
  routes['DELETE /family/m/devices/d'] = () => json({ data: { home: false, devices: [] } });
  render(
    <HomeGames
      child={{ id: 'm', first_name: 'Mateo', last_name: 'Ríos', relationship: 'MADRE' } as Child}
    />,
  );
  await userEvent.click(await screen.findByRole('button', { name: /^Olvidar/ }));
  await waitFor(() => expect(screen.queryByText('Equipos que lo recuerdan')).toBeNull());
  expect(screen.queryByRole('button', { name: /Abrir el espacio/ })).toBeNull();
});

it('la familia envía la foto de lo que hizo en casa', async () => {
  const work = {
    id: 't',
    course_id: 'c',
    title: 'Dibuja tu animal',
    course: 'Arte',
    due_at: null,
    state: 'PENDING',
    photos: 0,
    room: true,
  };
  routes['GET /family/m/home-work'] = () => json({ data: [work] });
  routes['POST /family/m/home-work/c/t'] = () =>
    json({ data: [{ ...work, state: 'SENT', photos: 1 }] });
  render(
    <HomePhotos
      child={{ id: 'm', first_name: 'Mateo', last_name: 'Ríos', relationship: 'MADRE' } as Child}
    />,
  );
  await userEvent.click(
    await screen.findByRole('button', { name: 'Enviar una foto: Dibuja tu animal' }),
  );
  await userEvent.upload(
    screen.getByLabelText('Enviar una foto'),
    new File(['x'], 'dibujo.png', { type: 'image/png' }),
  );
  expect(await screen.findByText(/Ya la hizo. 1 foto enviada/)).toBeInTheDocument();
  expect(sent('POST /family/m/home-work/c/t')[0]).toBeInstanceOf(FormData);
});
