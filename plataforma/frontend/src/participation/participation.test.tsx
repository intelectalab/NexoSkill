import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Draft } from '../courses/api';
import { ItemForm } from '../courses/ItemForm';
import type { VideoState } from './api';
import { Choice } from './Choice';
import { clock, toSeconds } from './clock';
import { PlainText } from './common';
import { Forum } from './Forum';
import { LiveClass } from './LiveClass';
import type { Events } from './players';
import * as players from './players';
import { Survey } from './Survey';
import { Video } from './Video';
import { Wall } from './Wall';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let routes: Record<string, (body: never) => Response>;
const calls: { key: string; body: unknown }[] = [];
const sent = (key: string) => calls.filter((c) => c.key === key).map((c) => c.body);
const at = { courseId: 'c1', itemId: 'i1' };
const ana = { name: 'Ana Prueba', staff: false, me: true };

beforeEach(() => {
  calls.length = 0;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  Element.prototype.scrollIntoView = () => undefined;
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1/courses/c1', '')}`;
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    calls.push({ key, body });
    const route = routes[key];
    return route
      ? Promise.resolve(route(body as never))
      : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('lee y escribe los momentos de un video', () => {
  expect([0, 9, 90, 3661].map(clock)).toEqual(['0:00', '0:09', '1:30', '1:01:01']);
  expect(['1:30', '45', ' 1:01:01 ', '1:75', 'x', ''].map(toSeconds)).toEqual([
    90,
    45,
    3661,
    null,
    null,
    null,
  ]);
});

it('reconoce el enlace de un video y rechaza lo demás', () => {
  const read = (url: string) => players.readSource(url)?.ref ?? null;
  expect(read('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3')).toBe('dQw4w9WgXcQ');
  expect(read('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
  expect(read('https://vimeo.com/76979871')).toBe('76979871');
  expect(read('https://ejemplo.test/a.mp4')).toBe('https://ejemplo.test/a.mp4');
  for (const bad of ['', 'hola', 'https://www.youtube.com/@canal', 'http://a.test/a.mp4'])
    expect(read(bad)).toBeNull();
});

it('lo que escribe un alumno no se interpreta: solo se enlazan sus direcciones seguras', () => {
  const { container } = render(
    <PlainText text={'<b>hola</b> mira https://ejemplo.test/a. javascript:alert(1)'} />,
  );
  expect(container.querySelector('b')).toBeNull();
  const link = screen.getByRole('link');
  expect(link).toHaveAttribute('href', 'https://ejemplo.test/a');
  expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  expect(screen.getAllByRole('link')).toHaveLength(1);
});

it('si la red falla al responder en el foro, el reintento lleva la misma clave', async () => {
  window.history.replaceState(null, '', '/cursos/c1/i1/t1');
  const topic = (replies: unknown[]) => ({
    data: {
      id: 't1',
      title: 'Duda',
      body: '¿Cómo?',
      author: ana,
      at: '2026-12-21T10:00:00Z',
      edited: false,
      hidden: false,
      can_edit: false,
      pinned: false,
      locked: false,
      files: [],
      likes: 0,
      liked: false,
      staff: false,
      open: true,
      replies,
    },
  });
  let fails = true;
  routes = {
    'GET /forum/i1/t1': () => json(topic([])),
    'POST /forum/i1/t1/replies': (body: { key: string; body: string }) => {
      if (fails) return json({}, 500);
      return json(
        topic([
          {
            ...{ id: body.key, body: body.body, author: ana, at: '2026-12-21T10:01:00Z' },
            ...{ edited: false, hidden: false, can_edit: true },
          },
        ]),
        201,
      );
    },
  };
  render(<Forum {...at} />);
  await userEvent.type(await screen.findByLabelText('Tu respuesta'), 'Así');
  await userEvent.click(screen.getByRole('button', { name: 'Responder' }));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  fails = false;
  await userEvent.click(screen.getByRole('button', { name: 'Responder' }));
  expect(await screen.findByText('1 respuesta')).toBeInTheDocument();
  const [first, second] = sent('POST /forum/i1/t1/replies') as { key: string }[];
  expect(first?.key).toBe(second?.key);
  expect(screen.getByLabelText('Tu respuesta')).toHaveValue('');
  // Sin permiso de docente no aparece nada para moderar
  expect(screen.queryByRole('button', { name: 'Ocultar' })).toBeNull();
});

it('en el muro, el docente aprueba lo que espera revisión', async () => {
  const post = {
    id: 'p1',
    body: 'Mi trabajo',
    author: { ...ana, me: false },
    at: '2026-12-21T10:00:00Z',
    pending: true,
    files: [],
    likes: 0,
    liked: false,
    can_delete: true,
  };
  routes = {
    'GET /wall/i1': () =>
      json({
        data: { text: '', review: true, open: true, staff: true, more: false, posts: [post] },
      }),
    'POST /wall/i1/p1/approve': () => new Response(null, { status: 204 }),
  };
  render(<Wall {...at} />);
  expect(await screen.findByText('Espera la revisión del docente')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Aprobar' }));
  expect(await screen.findByRole('button', { name: 'Me gusta' })).toBeInTheDocument();
  expect(screen.queryByText('Espera la revisión del docente')).toBeNull();
});

it('si una opción se llena mientras elige, lo dice y muestra cuál sigue libre', async () => {
  let full = false;
  const state = (mine: string | null) => ({
    data: {
      text: '¿Cuál?',
      results: 'AFTER',
      staff: false,
      open: true,
      mine,
      options: [
        { id: 'a', label: 'Agua', capacity: 1, full, votes: mine ? 1 : null },
        { id: 'b', label: 'Aire', capacity: null, full: false, votes: mine ? 1 : null },
      ],
    },
  });
  routes = {
    'GET /choice/i1': () => json(state(null)),
    'PUT /choice/i1': (body: { option_id: string }) => {
      full = true;
      return body.option_id === 'a'
        ? json({ code: 'OPTION_FULL', message: 'Esa opción ya está completa. Elige otra.' }, 409)
        : json(state('b'));
    },
  };
  render(<Choice {...at} />);
  await userEvent.click(await screen.findByRole('radio', { name: /Agua/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Votar' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('ya está completa');
  expect(screen.getByRole('radio', { name: /Agua/ })).toBeDisabled();
  await userEvent.click(screen.getByRole('radio', { name: /Aire/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Votar' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Tu voto está guardado');
  expect(screen.getByRole('button', { name: 'Cambiar mi voto' })).toBeDisabled();
});

it('la encuesta marca la pregunta que falta y agradece al enviar', async () => {
  const survey = (answered: boolean) => ({
    data: {
      text: '',
      anonymous: true,
      staff: false,
      open: true,
      answered,
      questions: [
        {
          ...{ id: 'q1', kind: 'ONE', text: '¿Te gustó?', required: true },
          options: [
            { id: 'o1', text: 'Sí' },
            { id: 'o2', text: 'No' },
          ],
        },
        { id: 'q2', kind: 'SCALE', text: '¿Cuánto?', required: false, options: [] },
      ],
    },
  });
  routes = {
    'GET /survey/i1': () => json(survey(false)),
    'POST /survey/i1': (body: { answers: Record<string, unknown> }) =>
      body.answers.q1
        ? json(survey(true))
        : json({ message: 'x', errors: { 'answers.q1': ['Responde esta pregunta.'] } }, 422),
  };
  render(<Survey {...at} />);
  expect(await screen.findByText(/Es anónima/)).toBeInTheDocument();
  // Sin páginas del docente, van de una en una, y no se pasa sin responder la obligatoria
  await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
  expect(await screen.findByText('Responde esta pregunta.')).toBeInTheDocument();
  expect(sent('POST /survey/i1')).toHaveLength(0);
  await userEvent.click(screen.getByRole('radio', { name: 'Sí' }));
  await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
  await userEvent.click(screen.getByRole('radio', { name: '4' }));
  await userEvent.click(screen.getByRole('button', { name: 'Enviar respuestas' }));
  expect(await screen.findByText(/tus respuestas llegaron/)).toBeInTheDocument();
  expect(sent('POST /survey/i1').at(-1)).toEqual({ answers: { q1: 'o1', q2: 4 } });
});

it('la clase muestra el botón solo cuando la sala está abierta', async () => {
  const shown = (state: string) => () =>
    json({
      data: {
        ...{ text: '', staff: false, starts_at: '2026-12-21T10:00:00Z', minutes: 60 },
        ...{ provider: 'ZOOM', cancelled: false, state, opens_in: 100, recording: false },
      },
    });
  routes = { 'GET /class/i1': shown('SOON') };
  render(<LiveClass {...at} />);
  expect(await screen.findByText(/10 minutos antes/)).toBeInTheDocument();
  expect(screen.queryByRole('link')).toBeNull();
  routes = { 'GET /class/i1': shown('OPEN') };
  act(() => void window.dispatchEvent(new Event('focus')));
  expect(await screen.findByRole('link', { name: 'Entrar a la clase' })).toHaveAttribute(
    'href',
    '/api/v1/courses/c1/class/i1/join',
  );
});

describe('video', () => {
  let events: Events;
  const control = { play: vi.fn(), pause: vi.fn(), seek: vi.fn(), destroy: vi.fn() };
  const question = (id: string) => ({
    id,
    kind: 'single',
    prompt: {
      stem: `¿${id}?`,
      options: [
        { id: 'a', text: 'Lima' },
        { id: 'b', text: 'Cusco' },
      ],
    },
    response: null,
    result: null,
  });
  const state = (over: Partial<VideoState> = {}): VideoState => ({
    text: '',
    source: { provider: 'YOUTUBE', ref: 'x', library: null, hash: null },
    no_skip: true,
    open: true,
    last: 0,
    max: 0,
    ended: false,
    pauses: [
      {
        ...{ id: 'p1', at: 10, kind: 'QUESTION', text: '', required: true, rewind: 5 },
        question: question('q1') as never,
      },
      {
        ...{ id: 'p2', at: 20, kind: 'NOTE', text: 'Mira la tabla', required: false },
        ...{ rewind: null, question: null },
      },
    ],
    ...over,
  });
  const play = (from: number, to: number) =>
    act(() => {
      for (let s = from; s <= to; s++) events.onTime(s);
    });

  beforeEach(() => {
    Object.values(control).forEach((f) => f.mockClear());
    vi.spyOn(players, 'mount').mockImplementation((_host, _source, _title, given) => {
      events = given;
      given.onReady(60);
      return Promise.resolve(control);
    });
  });
  const open = async (shown: VideoState) => {
    routes = {
      'GET /video/i1': () => json({ data: shown }),
      'PUT /video/i1/progress': (body: { ended: boolean }) => json({ data: { done: body.ended } }),
      'POST /video/i1/pauses/p1': (body: { response: { selected: string } }) =>
        json({
          data: {
            done: false,
            result:
              body.response.selected === 'a'
                ? { state: 'CORRECT', fraction: 1, feedback: [], solution: {}, explanation: 'Sí.' }
                : { state: 'RETRY', fraction: 0, feedback: [], hint: 'Piensa', discarded: ['b'] },
          },
        }),
    };
    render(<Video {...at} title="Clase 1" />);
    const button = await screen.findByRole('button', { name: /Ver el video|Seguir desde/ });
    expect(players.mount).not.toHaveBeenCalled();
    await userEvent.click(button);
    await vi.waitFor(() => expect(control.play).toHaveBeenCalled());
  };

  it('antes de responder se puede volver a ver el tramo, y al llegar pregunta otra vez', async () => {
    const [first] = state().pauses;
    await open(
      state({
        pauses: [{ ...(first as never as object), rewind: null, required: false } as never],
      }),
    );
    play(0, 10);
    const panel = await screen.findByRole('region', { name: 'Pregunta' });
    await userEvent.click(within(panel).getByRole('button', { name: 'Volver a ver desde 0:00' }));
    expect(control.seek).toHaveBeenLastCalledWith(0);
    expect(screen.queryByRole('region', { name: 'Pregunta' })).toBeNull();
    play(0, 10);
    expect(await screen.findByRole('region', { name: 'Pregunta' })).toBeInTheDocument();
  });

  it('se detiene en la pregunta, no deja saltarla y vuelve atrás si falla', async () => {
    await open(state());
    play(0, 10);
    expect(control.pause).toHaveBeenCalledTimes(1);
    const panel = await screen.findByRole('region', { name: 'Pregunta' });
    expect(panel).toHaveFocus();
    expect(within(panel).queryByRole('button', { name: 'Responder después' })).toBeNull();
    // Le da a reproducir sin responder
    play(11, 12);
    expect(control.seek).toHaveBeenLastCalledWith(10);

    await userEvent.click(within(panel).getByRole('radio', { name: /Cusco/ }));
    await userEvent.click(within(panel).getByRole('button', { name: 'Comprobar' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Volver a ver desde 0:05' }));
    expect(control.seek).toHaveBeenLastCalledWith(5);
    play(5, 10);
    await userEvent.click(await screen.findByRole('radio', { name: /Lima/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Comprobar otra vez' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Seguir el video' }));
    expect(screen.queryByRole('region', { name: 'Pregunta' })).toBeNull();
    const keys = (sent('POST /video/i1/pauses/p1') as { key: string }[]).map((c) => c.key);
    expect(new Set(keys).size).toBe(2);

    play(11, 20);
    expect(await screen.findByText('Mira la tabla')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Seguir el video' }));
    play(21, 30);
    expect(screen.queryByText('Mira la tabla')).toBeNull();
    act(() => events.onEnd());
    expect(await screen.findByText('Terminaste este video.')).toBeInTheDocument();
    expect(sent('PUT /video/i1/progress').at(-1)).toEqual({ second: 30, ended: true });
  });

  it('no deja adelantar la primera vez, y al llegar al final sin responder vuelve a la pregunta', async () => {
    await open(state());
    play(0, 3);
    act(() => events.onTime(40));
    expect(control.seek).toHaveBeenLastCalledWith(3);
    act(() => events.onEnd());
    expect(control.seek).toHaveBeenLastCalledWith(10);
    expect(await screen.findByRole('region', { name: 'Pregunta' })).toBeInTheDocument();
    expect(sent('PUT /video/i1/progress')).not.toContainEqual(
      expect.objectContaining({ ended: true }),
    );
  });

  it('si pide nota y no llegó, dice cuánto le falta y deja responder otra vez', async () => {
    routes = {
      'GET /video/i1': () =>
        json({ data: state({ ended: true, pauses: [], pass: { needed: 70, got: 50 } }) }),
      'POST /video/i1/again': () =>
        json({ data: state({ ended: true, pauses: [], pass: { needed: 70, got: 90 } }) }),
    };
    render(<Video {...at} title="Clase 1" />);
    expect(await screen.findByText(/Sacaste 50.% y se pide 70.%/)).toBeInTheDocument();
    expect(screen.queryByText('Terminaste este video.')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Responder otra vez' }));
    expect(await screen.findByText('Terminaste este video.')).toBeInTheDocument();
  });

  it('sigue por donde iba', async () => {
    await open(state({ last: 7, max: 7 }));
    expect(control.seek).toHaveBeenCalledWith(7);
  });
});

it('el docente arma un video con una pausa y ve qué falta', async () => {
  const course = { id: 'c1', sections: [{ id: 's1', title: 'U', items: [] }] } as unknown as Draft;
  routes = {
    'GET /bank': () => json({ data: { id: 'b1', topics: [] } }),
    'POST /items': () =>
      json(
        { message: 'x', errors: { 'shared.pauses.0.question_id': ['Elige la pregunta.'] } },
        422,
      ),
  };
  render(
    <ItemForm
      course={course}
      sectionId="s1"
      type="VIDEO"
      item={null}
      onSaved={() => undefined}
      onClose={() => undefined}
    />,
  );
  await userEvent.type(screen.getByLabelText('Título'), 'Clase 1');
  await userEvent.type(screen.getByLabelText('Enlace del video'), 'https://youtu.be/dQw4w9WgXcQ');
  expect(screen.getByRole('button', { name: 'Ver el video' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Agregar pausa' }));
  await userEvent.type(screen.getByLabelText('En qué momento se detiene'), '1:30');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar en el curso' }));
  expect(await screen.findByText('Elige la pregunta.')).toBeInTheDocument();
  expect(sent('POST /items')[0]).toMatchObject({
    type: 'VIDEO',
    shared: { url: 'https://youtu.be/dQw4w9WgXcQ', pauses: [{ at: 90, kind: 'QUESTION' }] },
  });
});

it('un video propio se sube desde su formulario y se cambia por un enlace al quitarlo', async () => {
  const course = { id: 'c1', sections: [{ id: 's1', title: 'U', items: [] }] } as unknown as Draft;
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:clase' }));
  routes = {
    'GET /bank': () => json({ data: { id: 'b1', topics: [] } }),
    'POST /api/v1/files': () =>
      json({
        data: { id: 'f1', name: 'clase.mp4', size: 900, mime: 'video/mp4', status: 'CLEAN' },
      }),
    'POST /items': () =>
      json({ message: 'x', errors: { 'shared.file_id': ['Súbelo de nuevo.'] } }, 422),
  };
  render(
    <ItemForm
      course={course}
      sectionId="s1"
      type="VIDEO"
      item={null}
      onSaved={() => undefined}
      onClose={() => undefined}
    />,
  );
  await userEvent.type(screen.getByLabelText('Título'), 'Clase 1');
  await userEvent.upload(
    screen.getByLabelText('O arrastra aquí tu archivo de video'),
    new File(['v'], 'clase.mp4', { type: 'video/mp4' }),
  );
  expect(await screen.findByText('clase.mp4')).toBeInTheDocument();
  expect(screen.queryByLabelText('Enlace del video')).toBeNull();
  expect(screen.getByRole('button', { name: 'Ver el video' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Guardar en el curso' }));
  expect(await screen.findByText('Súbelo de nuevo.')).toBeInTheDocument();
  expect(sent('POST /items')[0]).toMatchObject({ shared: { url: '', file_id: 'f1', file: null } });
  await userEvent.click(screen.getByRole('button', { name: /clase\.mp4$/ }));
  expect(screen.getByLabelText('Enlace del video')).toBeInTheDocument();
});
