import { existsSync, readFileSync } from 'node:fs';

import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Activity } from './Activity';
import type { ActivityState, Prompt, Result } from './api';
import { BankView } from './BankView';
import { groups, kinds } from './kinds';
import { Player } from './Player';
import { type Picked, QuestionPicker } from './QuestionPicker';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let routes: Record<string, () => Response>;
const calls: { key: string; url: string; body: unknown }[] = [];

beforeEach(() => {
  calls.length = 0;
  Element.prototype.scrollIntoView = () => undefined;
  window.scrollTo = () => undefined;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').split('?')[0] ?? ''}`;
    calls.push({
      key,
      url,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    const route = routes[key];
    return route ? Promise.resolve(route()) : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const SCOPE = '../../PROTPTIPO/NexoSkill_v21.1/prototipo-simple/ALCANCE.md';
const scope = existsSync(SCOPE) ? readFileSync(SCOPE, 'utf8') : null;

it.skipIf(scope === null)(
  'la página de tipos muestra los grupos y las cantidades de ALCANCE.md',
  () => {
    for (const group of groups) {
      const row = new RegExp(`\\| \\*\\*${group.name}\\*\\* \\| (.+) \\|`).exec(scope ?? '')?.[1];
      expect(Object.keys(group.kinds).length + group.pending.length, group.name).toBe(
        row?.split(' · ').length,
      );
    }
  },
);

const chip = (id: string) => ({ id, text: id.toUpperCase() });
type User = ReturnType<typeof userEvent.setup>;
const press = (name: string | RegExp) => async (user: User) =>
  user.click(screen.getByRole('button', { name }));

/** Por tipo: qué recibe, cómo se responde solo con el teclado o tocando, y qué se envía. */
const cases: Record<
  string,
  { prompt: object; solution: unknown; act: (user: User) => Promise<void>; sends: unknown }
> = {
  single: {
    prompt: { options: [chip('a'), chip('b')] },
    solution: { selected: 'a' },
    act: (user) => user.click(screen.getByRole('radio', { name: /B$/ })),
    sends: { selected: 'b' },
  },
  multi: {
    prompt: { options: [chip('x'), chip('y'), chip('z')] },
    solution: { selected: ['x'] },
    act: async (user) => {
      await user.click(screen.getByRole('checkbox', { name: /X$/ }));
      await user.click(screen.getByRole('checkbox', { name: /Z$/ }));
    },
    sends: { selected: ['x', 'z'] },
  },
  tf: {
    prompt: { statements: [chip('a'), chip('b')] },
    solution: { values: { a: true, b: false } },
    act: async (user) => {
      const [first, second] = screen.getAllByRole('radiogroup');
      await user.click(within(first as HTMLElement).getByRole('radio', { name: 'Falso' }));
      await user.click(within(second as HTMLElement).getByRole('radio', { name: 'Verdadero' }));
    },
    sends: { values: { a: false, b: true } },
  },
  match: {
    prompt: { left: [chip('l1'), chip('l2')], right: [chip('r1'), chip('r2'), chip('r3')] },
    solution: { pairs: { l1: 'r1', l2: 'r2' } },
    act: async (user) => {
      await press('R3')(user);
      await press(/^L1/)(user);
      await press('R2')(user);
      await press(/^L2/)(user);
      // Cambia de idea: otra ficha en el mismo espacio
      await press('R1')(user);
      await press(/^L1/)(user);
    },
    sends: { pairs: { l1: 'r1', l2: 'r2' } },
  },
  order: {
    prompt: { items: [chip('a'), chip('b'), chip('c')] },
    solution: { sequence: ['b', 'a', 'c'] },
    act: async (user) => {
      await press('Subir: C')(user);
      await press('Bajar: A')(user);
    },
    sends: { sequence: ['c', 'a', 'b'] },
  },
  drag_words: {
    prompt: { segments: ['Tiene ', { slot: 's1' }, '.'], bank: [chip('w1'), chip('w2')] },
    solution: { slots: { s1: 'w1' } },
    act: async (user) => {
      await press('W2')(user);
      await press(/^Espacio 1/)(user);
    },
    sends: { slots: { s1: 'w2' } },
  },
  numeric: {
    prompt: {},
    solution: { value: '90' },
    act: (user) => user.type(screen.getByLabelText('Tu respuesta'), '3/4'),
    sends: { value: '3/4' },
  },
  short_text: {
    prompt: { max_length: 100 },
    solution: { texts: ['uno', 'dos'] },
    act: (user) => user.type(screen.getByLabelText('Tu respuesta'), 'tres'),
    sends: { text: 'tres' },
  },
  essay: {
    prompt: { min_words: 2, max_words: null, criteria: [{ id: 'c', text: 'Claridad', points: 1 }] },
    solution: { text: 'Un modelo' },
    act: (user) => user.type(screen.getByLabelText('Tu respuesta'), 'Hola a todos'),
    sends: { text: 'Hola a todos' },
  },
};

it('cada tipo disponible tiene su caso aquí', () => {
  expect(Object.keys(cases).sort()).toEqual(Object.keys(kinds).sort());
});

it.each(Object.entries(cases))(
  '%s: se responde sin arrastrar y muestra la solución al cerrar',
  async (kind, { prompt, solution, act, sends }) => {
    const user = userEvent.setup();
    const result = {
      state: kind === 'essay' ? 'SENT' : 'WRONG',
      fraction: 0,
      feedback: [],
      solution,
      explanation: 'Porque sí.',
    } as Result;
    const onCheck = vi.fn(() => Promise.resolve(result));
    render(
      <Player
        kind={kind}
        prompt={{ stem: 'Pregunta', ...prompt } as Prompt}
        response={null}
        result={null}
        onCheck={onCheck}
      >
        <p>Sigue</p>
      </Player>,
    );
    const button = screen.getByRole('button', { name: /^(Comprobar|Enviar)/ });
    // Ordenar ya empieza con un orden; en los demás no se envía nada vacío
    if (kind !== 'order') expect(button).toBeDisabled();
    await act(user);
    await user.click(button);
    expect(onCheck).toHaveBeenCalledWith(sends);
    expect(await screen.findByText('Porque sí.')).toBeInTheDocument();
    expect(
      screen.getByText(kind === 'essay' ? 'Un ejemplo de respuesta' : 'Respuesta correcta'),
    ).toBeInTheDocument();
    expect(screen.getByText('Sigue')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(Comprobar|Enviar)/ })).toBeNull();
  },
);

it.each(Object.entries(kinds))('%s: su formulario abre vacío y con el ejemplo', (_, kind) => {
  const onChange = vi.fn();
  const view = render(<kind.Form value={kind.empty} onChange={onChange} errors={{}} />);
  view.rerender(<kind.Form value={kind.sample.content} onChange={onChange} errors={{}} />);
  expect(onChange).not.toHaveBeenCalled();
  expect(view.container.querySelectorAll('input, textarea').length).toBeGreaterThan(0);
});

const activity = (questions: ActivityState['questions']): ActivityState => ({
  attempt: 1,
  finished: false,
  percent: null,
  questions,
});
const single = (id: string) => ({
  id,
  kind: 'single',
  prompt: { stem: `Pregunta ${id}`, options: [chip('a'), chip('b'), chip('c')] },
  response: null,
  result: null,
});

it('la actividad da una pista, descarta la opción y termina con el resultado', async () => {
  const user = userEvent.setup();
  const answer = 'POST /learn/courses/c/items/i/questions/q1';
  routes = {
    [answer]: () =>
      json({
        data: {
          result: {
            state: 'RETRY',
            fraction: 0,
            feedback: ['Eso es otra cosa.'],
            hint: 'Mira bien.',
            discarded: ['b'],
          },
          finished: false,
          percent: null,
        },
      }),
  };
  render(<Activity courseId="c" itemId="i" initial={activity([single('q1')])} />);
  await user.click(screen.getByRole('radio', { name: /B$/ }));
  await user.click(screen.getByRole('button', { name: 'Comprobar' }));
  expect(await screen.findByText('Mira bien.')).toBeInTheDocument();
  expect(document.activeElement).toHaveTextContent('Mira bien.');
  expect(screen.getByText('Eso es otra cosa.')).toBeInTheDocument();
  expect(screen.getByRole('radio', { name: /Descartada/ })).toBeDisabled();
  expect(screen.queryByText('Respuesta correcta')).toBeNull();

  routes[answer] = () =>
    json({
      data: {
        result: {
          state: 'CORRECT',
          fraction: 1,
          feedback: [],
          solution: { selected: 'a' },
          explanation: 'Así es.',
        },
        finished: true,
        percent: 100,
      },
    });
  await user.click(screen.getByRole('radio', { name: /A$/ }));
  await user.click(screen.getByRole('button', { name: 'Comprobar otra vez' }));
  expect(await screen.findByText('¡Correcto!')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Ver resultado' }));
  expect(screen.getByText('100 % bien')).toBeInTheDocument();
});

it('si se corta la conexión, el reintento lleva la misma clave', async () => {
  const user = userEvent.setup();
  routes = {};
  render(<Activity courseId="c" itemId="i" initial={activity([single('q1')])} />);
  await user.click(screen.getByRole('radio', { name: /A$/ }));
  await user.click(screen.getByRole('button', { name: 'Comprobar' }));
  await screen.findByRole('alert');
  await user.click(screen.getByRole('button', { name: 'Comprobar' }));
  await screen.findByRole('alert');
  await user.click(screen.getByRole('radio', { name: /B$/ }));
  await user.click(screen.getByRole('button', { name: 'Comprobar' }));
  await screen.findByRole('alert');
  const keys = calls.map((c) => (c.body as { key: string }).key);
  expect(keys).toHaveLength(3);
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).not.toBe(keys[0]);
});

const topic = {
  id: 't1',
  unit: 'Ciencias',
  title: 'El cuerpo',
  concept: '',
  questions: 0,
  before: [],
  can_change: true,
};
const row = (id: string, change = {}) => ({
  id,
  kind: 'single',
  stem: `Pregunta ${id}`,
  topic: 'El cuerpo',
  level: 1,
  status: 'PUBLISHED',
  has_changes: false,
  brought: false,
  can_change: true,
  ...change,
});
const page = (...data: unknown[]) =>
  json({ data, meta: { total: data.length, page: 1, pages: 1 } });

it('el docente crea una pregunta desde el ejemplo y ve los errores en su campo', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /courses/c/bank': () => json({ data: { id: 'b', course_id: 'c', topics: [topic] } }),
    'GET /banks/b/questions': () => page(),
    'POST /banks/b/questions': () =>
      json({ errors: { 'content.options.1.text': ['Escribe esta opción.'] } }, 422),
  };
  render(<BankView courseId="c" />);
  expect(await screen.findByText(/Todavía no hay preguntas/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Crear pregunta' }));
  await user.click(screen.getByRole('button', { name: /Opción múltiple/ }));
  await user.click(screen.getByRole('button', { name: 'Llenar con un ejemplo' }));
  await user.click(screen.getByRole('button', { name: 'Publicar' }));
  expect(await screen.findByText('Escribe esta opción.')).toBeInTheDocument();
  expect(screen.getByLabelText('Opción 2')).toHaveAttribute('aria-invalid', 'true');

  routes['POST /banks/b/questions'] = () => json({ data: {} }, 201);
  routes['GET /banks/b/questions'] = () => page(row('q1'));
  await user.click(screen.getByRole('button', { name: 'Guardar borrador' }));
  expect(await screen.findByText('Pregunta q1')).toBeInTheDocument();
  const sent = calls.filter((c) => c.key === 'POST /banks/b/questions').map((c) => c.body);
  expect(sent[0]).toMatchObject({ kind: 'single', topic_id: 't1', level: 1, publish: true });
  expect(sent[1]).toMatchObject({ publish: false });
});

it('una pregunta de otro docente se abre solo para verla', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /bank': () => json({ data: { id: 'b', course_id: null, topics: [topic] } }),
    'GET /banks/b/questions': () => page(row('q1', { can_change: false })),
    'GET /questions/q1': () =>
      json({
        data: {
          id: 'q1',
          bank_id: 'b',
          topic_id: 't1',
          level: 2,
          status: 'PUBLISHED',
          version: 1,
          has_changes: false,
          can_change: false,
          used_in: ['Biología'],
          kind: 'single',
          ...kinds.single?.sample,
        },
      }),
  };
  render(<BankView />);
  await screen.findByText('Pregunta q1');
  expect(screen.queryByRole('button', { name: /^Quitar/ })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Abrir: Pregunta q1' }));
  expect(await screen.findByText('Se usa en: Biología.')).toBeInTheDocument();
  expect(screen.getByLabelText('Pregunta')).toBeDisabled();
  expect(screen.queryByRole('button', { name: /Publicar|Guardar/ })).toBeNull();
  expect(screen.getByRole('button', { name: 'Ver como alumno' })).toBeEnabled();
});

it('el banco avisa si no se pudo abrir', async () => {
  routes = {};
  render(<BankView />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Revisa tu conexión');
});

it('la actividad se arma con preguntas publicadas y sin repetir', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /courses/c/bank': () => json({ data: { id: 'b', course_id: 'c', topics: [topic] } }),
    'GET /banks/b/questions': () => page(row('q1'), row('q2')),
  };
  const onChange = vi.fn();
  const picked: Picked[] = [{ id: 'q1', kind: 'single', stem: 'Pregunta q1' }];
  render(<QuestionPicker courseId="c" picked={picked} onChange={onChange} />);
  await user.click(await screen.findByRole('button', { name: 'Agregar: Pregunta q2' }));
  expect(screen.queryByRole('button', { name: 'Agregar: Pregunta q1' })).toBeNull();
  expect(onChange).toHaveBeenCalledWith([
    ...picked,
    { id: 'q2', kind: 'single', stem: 'Pregunta q2' },
  ]);
  expect(calls.at(-1)?.url).toContain('status=PUBLISHED');
});
