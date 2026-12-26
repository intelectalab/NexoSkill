import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { SharedSettings } from '../../participation/api';
import { ItemComments } from '../../participation/Comments';
import { toWebVtt } from '../../participation/clock';
import type { Draft, DraftItem, ItemInput, ItemType } from '../api';
import { ItemView } from '../Learn';
import { ItemForm } from '../ItemForm';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let routes: Record<string, (body: never) => Response>;
const calls: { key: string; body: unknown }[] = [];
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const saved = () => calls.find((c) => c.key === 'POST /courses/c1/items')?.body as ItemInput;

const course = {
  id: 'c1',
  title: 'Seguridad en el trabajo',
  version: 1,
  sections: [
    { id: 's1', title: 'Antes de empezar', items: [] },
    { id: 's2', title: 'Riesgos', items: [] },
  ],
} as unknown as Draft;

const open = (type: ItemType, item: DraftItem | null = null) =>
  render(
    <ItemForm
      course={course}
      sectionId="s1"
      type={type}
      item={item}
      onSaved={() => undefined}
      onClose={() => undefined}
    />,
  );

beforeEach(() => {
  calls.length = 0;
  localStorage.clear();
  sessionStorage.clear();
  routes = { 'POST /courses/c1/items': () => json({ data: course }, 201) };
  Element.prototype.scrollIntoView = () => undefined;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '')}`;
    calls.push({
      key,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body,
    });
    const route = routes[key];
    return route
      ? Promise.resolve(route((calls.at(-1)?.body ?? null) as never))
      : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('una plantilla de foro llena la consigna y sus reglas, y el módulo se elige a la derecha', async () => {
  open('FORUM');
  await userEvent.click(button('Debate'));
  expect(screen.getByLabelText('Título')).toHaveValue('Un caso para conversar');
  expect(screen.getByLabelText('Deben participar antes de leer a los demás')).toBeChecked();
  await userEvent.selectOptions(screen.getByLabelText('Módulo'), 'Riesgos');
  await userEvent.click(button('Guardar en el curso'));
  await waitFor(() => expect(saved()).toBeDefined());
  expect(saved()).toMatchObject({
    section_id: 's2',
    title: 'Un caso para conversar',
    shared: { mode: 'ONE', first: true, complete: 'BOTH' },
  });
});

it('antes de cambiar lo que escribió por una plantilla, pregunta', async () => {
  open('CHOICE');
  await userEvent.type(screen.getByLabelText('Título'), 'Mi pregunta');
  await userEvent.click(button('Formar grupos'));
  expect(screen.getByLabelText('Título')).toHaveValue('Mi pregunta');
  await userEvent.click(button('Sí, cambiarlo'));
  expect(await screen.findByDisplayValue('Elige tu grupo')).toBeInTheDocument();
  expect(screen.getByDisplayValue('Grupo 4')).toBeInTheDocument();
});

it('guarda solo lo que va escribiendo y al volver sigue donde quedó', async () => {
  open('LINK');
  await userEvent.type(screen.getByLabelText('Título'), 'Norma');
  expect(await screen.findByText(/^Borrador guardado/, {}, { timeout: 3000 })).toBeInTheDocument();
  cleanup();

  open('LINK');
  expect(screen.getByText('Seguimos donde lo dejaste.')).toBeInTheDocument();
  expect(screen.getByLabelText('Título')).toHaveValue('Norma');
  await userEvent.click(button('Empezar de nuevo'));
  expect(screen.getByLabelText('Título')).toHaveValue('');
  cleanup();

  open('LINK');
  expect(screen.queryByText('Seguimos donde lo dejaste.')).toBeNull();
});

it('un borrador viejo no pisa lo que otra persona guardó después', async () => {
  const link = (title: string): DraftItem =>
    ({
      ...{ id: 'i1', section_id: 's1', type: 'LINK', title, text: null, url: 'https://a.test' },
      ...{ file: null, files: [], pages: [], questions: [] },
      rule: {
        ...{ visible: true, required: true, completion: 'VIEW' },
        ...{ opens_at: null, closes_at: null, after: null },
      },
    }) as DraftItem;
  open('LINK', link('Uno'));
  await userEvent.type(screen.getByLabelText('Título'), ' y medio');
  await screen.findByText(/^Borrador guardado/, {}, { timeout: 3000 });
  cleanup();
  open('LINK', link('Dos'));
  expect(screen.getByLabelText('Título')).toHaveValue('Dos');
});

it('arma una encuesta: plantilla, condición, duplicar, y la ve como el alumno', async () => {
  open('SURVEY');
  await userEvent.click(button(/^Satisfacción del curso/));
  const third = within(screen.getByRole('region', { name: 'Pregunta 3' }));
  expect(third.getByText('Solo si la 1 tiene 3 estrellas o menos')).toBeInTheDocument();

  // Sin la primera, la tercera ya no depende de nada
  const first = within(screen.getByRole('region', { name: 'Pregunta 1' }));
  await userEvent.click(first.getByRole('button', { name: 'Duplicar' }));
  await userEvent.click(
    within(screen.getByRole('region', { name: 'Pregunta 1' })).getByRole('button', {
      name: 'Quitar',
    }),
  );
  expect(screen.queryByText(/^Solo si la 1/)).toBeNull();

  await userEvent.click(button('Vista del alumno'));
  expect(screen.getByText('Parte 1 de 8')).toBeInTheDocument();
  await userEvent.click(button('Siguiente'));
  expect(await screen.findByText('Responde esta pregunta.')).toBeInTheDocument();

  await userEvent.click(button('Preguntas'));
  await userEvent.click(button('Guardar en el curso'));
  await waitFor(() => expect(saved()).toBeDefined());
  const { questions, anonymous } = saved().shared as SharedSettings['SURVEY'];
  expect(anonymous).toBe(true);
  expect(questions).toHaveLength(8);
  expect(questions.every((q) => q.if === null)).toBe(true);
});

it('lleva una pregunta copiada a otra encuesta y avisa si algo puede decir quién fue', async () => {
  open('SURVEY');
  await userEvent.click(button(/^Antes de empezar/));
  await userEvent.click(
    within(screen.getByRole('region', { name: 'Pregunta 1' })).getByRole('button', {
      name: 'Copiar a otra encuesta',
    }),
  );
  cleanup();
  localStorage.clear();
  open('SURVEY');
  await userEvent.click(button('Pegar la pregunta copiada'));
  expect(
    within(screen.getByRole('region', { name: 'Pregunta 2' })).getAllByText(/¿Cuánto sabes hoy/),
  ).not.toHaveLength(0);
  expect(screen.queryByText(/pueden decir de quién/)).toBeNull();
  await userEvent.click(button('Fecha'));
  expect(screen.getByText(/pueden decir de quién/)).toBeInTheDocument();
});

it('una clase se repite solo al crearla', async () => {
  open('LIVE');
  await userEvent.selectOptions(screen.getByLabelText('Se repite'), 'WEEK');
  const times = screen.getByLabelText('Cuántas clases en total');
  await userEvent.clear(times);
  await userEvent.type(times, '4');
  await userEvent.click(button('Guardar en el curso'));
  await waitFor(() => expect(saved()).toBeDefined());
  expect(saved().repeat).toEqual({ every: 'WEEK', second: null, times: 4 });
});

it('«Ver como alumno» muestra lo escrito sin pedir nada al servidor', async () => {
  open('GLOSSARY');
  await userEvent.type(screen.getByLabelText('Título'), 'Palabras');
  await userEvent.click(button('Añadir palabra'));
  await userEvent.type(screen.getByLabelText('Palabra 1'), 'Arnés');
  await userEvent.type(screen.getByLabelText('Significado'), 'Sujeta el cuerpo');
  await userEvent.click(button('Ver como alumno'));
  const view = within(await screen.findByRole('dialog'));
  expect(await view.findByText('Sujeta el cuerpo')).toBeInTheDocument();
  expect(calls).toHaveLength(0);
});

it('un libro se completa al llegar al último capítulo', async () => {
  const place = (done: boolean) => ({
    data: {
      ...{ id: 'c1', title: 'C', level: 'SCHOOL', summary: null, progress: 0 },
      sections: [
        {
          ...{ id: 's1', title: 'U' },
          items: [
            {
              ...{ id: 'i1', type: 'BOOK', title: 'Manual', required: true, completion: 'READ' },
              ...{ done, lock: null, text: null },
            },
          ],
        },
      ],
    },
  });
  routes = {
    'GET /learn/courses/c1/items/i1': () =>
      json({
        data: {
          ...{ id: 'i1', level: 'SCHOOL', type: 'BOOK', title: 'Manual' },
          ...{ completion: 'READ', done: false },
          content: {
            pages: [
              { title: 'Uno', body: 'a' },
              { title: 'Dos', body: 'b' },
            ],
          },
        },
      }),
    'GET /learn/courses/c1': () => json(place(false)),
    'POST /learn/courses/c1/items/i1/done': () => json(place(true)),
  };
  render(<ItemView courseId="c1" itemId="i1" />);
  await screen.findByText('Se completa al llegar al último capítulo.');
  const done = () => calls.filter((c) => c.key.endsWith('/done'));
  expect(done()).toHaveLength(0);
  await userEvent.click(button('Capítulo siguiente'));
  await waitFor(() => expect(done()).toHaveLength(1));
  await waitFor(() =>
    expect(screen.queryByText('Se completa al llegar al último capítulo.')).toBeNull(),
  );
});

it('comenta una vez aunque reintente, y borra lo suyo', async () => {
  const one = {
    ...{ id: 'k1', body: 'Muy claro', at: '2026-12-26T10:00:00Z', can_delete: true },
    author: { name: 'Ana', staff: false, me: true },
  };
  let fails = true;
  routes = {
    'GET /x': () => json({ data: { open: true, comments: [] } }),
    'POST /x': () => {
      if (!fails) return json({ data: { open: true, comments: [one] } });
      fails = false;
      return json({ message: 'Inténtalo otra vez.' }, 500);
    },
    'DELETE /x/k1': () => json({ data: { open: true, comments: [] } }),
  };
  render(<ItemComments path="/x" />);
  await userEvent.type(await screen.findByRole('textbox'), 'Muy claro');
  await userEvent.click(button('Comentar'));
  await screen.findByRole('alert');
  await userEvent.click(button('Comentar'));
  expect(await screen.findByText('Muy claro', { selector: ':not(textarea)' })).toBeInTheDocument();
  const keys = calls.filter((c) => c.key === 'POST /x').map((c) => (c.body as { key: string }).key);
  expect(keys[0]).toBe(keys[1]);
  await userEvent.click(button('Quitar el comentario de Tú'));
  await waitFor(() => expect(screen.queryByText('Muy claro')).toBeNull());
});

it('pasa subtítulos .srt a los que entiende el navegador', () => {
  expect(toWebVtt('1\r\n00:00:01,500 --> 00:00:03,000\r\nHola, 5,200 veces')).toBe(
    'WEBVTT\n\n1\n00:00:01.500 --> 00:00:03.000\nHola, 5,200 veces',
  );
  expect(toWebVtt('cualquier cosa')).toBeNull();
});
