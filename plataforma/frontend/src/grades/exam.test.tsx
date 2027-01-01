import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { ExamRules, ExamState, QuizAttempt, QuizCover, QuizSettings } from './api';
import { preset, summary, warnings } from './exam';
import { ExamBoard } from './ExamBoard';
import { Quiz } from './Quiz';
import { emptyQuiz, QuizFields } from './QuizFields';

let routes: Record<string, () => Response> = {};
let calls: { key: string; body: unknown }[] = [];
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const data = (value: unknown) => () => json({ data: value });
const done = () => new Response(null, { status: 204 });
const sent = (key: string) => calls.filter((c) => c.key === key).map((c) => c.body);

beforeEach(() => {
  calls = [];
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '')}`;
    calls.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body });
    const route = routes[key];
    return route ? Promise.resolve(route()) : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const path = '/learn/courses/c/quizzes/i';
const plainRules: ExamRules = {
  behaviour: 'DEFERRED',
  per_page: 1,
  sequential: false,
  expired: 'SUBMIT',
  wrong_penalty: 0,
  partial: true,
  max_exits: null,
};
const cover = (rules: Partial<QuizCover['rules']> = {}, over: Partial<QuizCover> = {}) => ({
  questions: 3,
  minutes: 30,
  policy: 'BEST',
  attempts_max: 1,
  attempts_left: 1,
  answers: 'END',
  closes_at: null,
  closed: false,
  open: null,
  percent: null,
  attempts: [],
  message: null,
  rules: { ...plainRules, grace: null, extra: false, ...rules },
  needs_code: false,
  outside: false,
  next_at: null,
  ...over,
});
const question = (id: string, position: number, over = {}) => ({
  id,
  kind: 'single',
  points: 2,
  position,
  prompt: {
    stem: `Pregunta ${id}`,
    options: [
      { id: 'l', text: 'Lima' },
      { id: 'c', text: 'Cusco' },
    ],
  },
  response: null,
  answered: false,
  problem: null,
  ...over,
});
const attempt = (rules: Partial<ExamRules> = {}, over: Partial<QuizAttempt> = {}) => ({
  id: 'a',
  number: 1,
  running: true,
  reason: null,
  answers_shown: false,
  answers: 'END',
  percent: null,
  seconds_left: 1800,
  grace: false,
  rules: { ...plainRules, ...rules },
  page: null,
  exits: 0,
  total: 3,
  questions: [question('p', 1), question('q', 2), question('r', 3)],
  ...over,
});
const running = (rules: Partial<ExamRules>, over: Partial<QuizAttempt> = {}) => {
  routes = {
    [`GET ${path}`]: data(cover({}, { open: 'a' })),
    [`GET ${path}/attempts/a`]: data(attempt(rules, over)),
  };
};

it('avisa las reglas antes de empezar y pide la clave', async () => {
  routes = {
    [`GET ${path}`]: data(
      cover({ sequential: true, max_exits: 3, wrong_penalty: 25 }, { needs_code: true }),
    ),
    [`POST ${path}/attempts`]: () =>
      json({ code: 'WRONG_CODE', message: 'Esa no es la clave. Pídesela a tu docente.' }, 409),
  };
  render(<Quiz courseId="c" itemId="i" />);
  expect(await screen.findByText(/no podrás volver a una página/)).toBeTruthy();
  expect(screen.getByText(/sales de esta ventana 3 veces, el examen se entrega solo/)).toBeTruthy();
  expect(screen.getByText(/resta 25 % del puntaje/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Empezar' })).toBeDisabled();
  await userEvent.type(screen.getByLabelText('Clave'), 'turno1{Enter}');
  expect(await screen.findByText(/Esa no es la clave/)).toBeTruthy();
  expect(sent(`POST ${path}/attempts`)).toEqual([{ code: 'turno1' }]);
});

it('varias por página: muestra dos y pasa a la que falta', async () => {
  running({ per_page: 2 });
  render(<Quiz courseId="c" itemId="i" />);
  expect(await screen.findByText('Pregunta q')).toBeTruthy();
  expect(screen.getByText('Página 1 de 2')).toBeTruthy();
  expect(screen.queryByText('Pregunta r')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: /^Pregunta 3 de 3/ }));
  expect(screen.getByText('Pregunta r')).toBeTruthy();
  expect(screen.queryByText('Pregunta p')).toBeNull();
});

it('si solo avanza, no hay mapa y pregunta antes de dejar una en blanco', async () => {
  running({ sequential: true }, { page: 1, questions: [question('p', 1)] as never });
  routes['POST /quiz-attempts/a/advance'] = done;
  render(<Quiz courseId="c" itemId="i" />);
  await screen.findByText('Pregunta p');
  expect(screen.queryByRole('navigation', { name: 'Preguntas' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
  expect(screen.getByText(/Dejas 1 pregunta sin responder y no podrás volver/)).toBeTruthy();
  routes[`GET ${path}/attempts/a`] = data(
    attempt({ sequential: true }, { page: 2, questions: [question('q', 2)] as never }),
  );
  await userEvent.click(screen.getByRole('button', { name: 'Sí, pasar' }));
  expect(await screen.findByText('Pregunta q')).toBeTruthy();
  expect(sent('POST /quiz-attempts/a/advance')).toEqual([{ from: 1 }]);
  await userEvent.click(screen.getByRole('button', { name: 'Terminar y entregar' }));
  expect(screen.getByText(/Te falta ver 1 pregunta/)).toBeTruthy();
});

it('con reintentos, comprueba, descarta la que no era y al acertar ya no se cambia', async () => {
  running({ behaviour: 'INTERACTIVE' });
  const check = 'POST /quiz-attempts/a/questions/p/check';
  routes[check] = data({
    state: 'RETRY',
    fraction: 0,
    feedback: [],
    hint: 'Está en la costa',
    discarded: ['c'],
  });
  render(<Quiz courseId="c" itemId="i" />);
  expect(await screen.findByRole('button', { name: 'Comprobar' })).toBeDisabled();
  await userEvent.click(screen.getByRole('radio', { name: /Cusco/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Comprobar' }));
  expect(await screen.findByText('Está en la costa')).toBeTruthy();
  routes[check] = data({
    state: 'CORRECT',
    fraction: 1,
    feedback: [],
    explanation: 'Es Lima',
    solution: { correct: 'l' },
  });
  await userEvent.click(screen.getByRole('radio', { name: /Lima/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Comprobar otra vez' }));
  expect(await screen.findByText('Es Lima')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Comprobar/ })).toBeNull();
  const keys = sent(check).map((b) => (b as { key: string }).key);
  expect(new Set(keys).size).toBe(2);
});

it('si la red falla al comprobar, repite con la misma clave', async () => {
  running({ behaviour: 'IMMEDIATE' });
  render(<Quiz courseId="c" itemId="i" />);
  await userEvent.click(await screen.findByRole('radio', { name: /Lima/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Comprobar' }));
  await screen.findByRole('alert');
  await userEvent.click(screen.getByRole('button', { name: 'Comprobar' }));
  const keys = sent('POST /quiz-attempts/a/questions/p/check').map(
    (b) => (b as { key: string }).key,
  );
  expect(keys).toHaveLength(2);
  expect(new Set(keys).size).toBe(1);
});

it('en los minutos de gracia ya no responde, pero entrega', async () => {
  running({ expired: 'GRACE' }, { grace: true, seconds_left: 120 });
  render(<Quiz courseId="c" itemId="i" />);
  expect(await screen.findByText(/Se acabó el tiempo para responder/)).toBeTruthy();
  expect(screen.getByRole('radio', { name: /Lima/ })).toBeDisabled();
  expect(screen.getAllByRole('button', { name: 'Terminar y entregar' })[0]).toBeEnabled();
});

it('anota la salida solo si dura más de un segundo, y al volver también', async () => {
  running({ max_exits: 3 });
  const events = 'POST /quiz-attempts/a/events';
  routes[events] = data({ exits: 1, finished: false });
  render(<Quiz courseId="c" itemId="i" />);
  await screen.findByText('Pregunta p');
  const see = vi.spyOn(document, 'visibilityState', 'get');
  const turn = (to: 'hidden' | 'visible') => {
    see.mockReturnValue(to);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
  };
  turn('hidden');
  turn('visible');
  expect(sent(events)).toEqual([]);
  turn('hidden');
  await act(() => new Promise((next) => setTimeout(next, 1100)));
  turn('visible');
  expect(await screen.findByText(/Saliste de la ventana 1 de 3 veces/)).toBeTruthy();
  await vi.waitFor(() =>
    expect(sent(events).map((b) => (b as { kind: string }).kind)).toEqual(['LEFT', 'BACK']),
  );
  see.mockRestore();
});

it('el punto de partida no toca las preguntas ni la clave', () => {
  const mine: QuizSettings = {
    ...emptyQuiz,
    questions: [{ id: 'p', points: 3 }] as never,
    has_code: true,
    code: 'abcd',
  };
  const final = preset(mine, 'final', true);
  expect(final).toMatchObject({ minutes: 120, sequential: true, max_exits: 3, answers: 'CLOSE' });
  expect(final.questions).toBe(mine.questions);
  expect(final.code).toBe('abcd');
  expect(preset(final, 'admission', false)).toMatchObject({
    wrong_penalty: 25,
    max_exits: null,
    sequential: false,
    answers: 'END',
  });
});

it('dice en frases cómo queda y qué falta corregir', () => {
  const at = (h: number) => new Date(Date.UTC(2027, 0, 5, h)).toISOString();
  const quiz: QuizSettings = {
    ...emptyQuiz,
    minutes: 90,
    picks: [{ topic: 't', level: 2, count: 5, points: 2 }],
    wrong_penalty: 25,
  };
  const always = { opens_at: null, closes_at: null };
  expect(summary(quiz, always)).toBe(
    'Está siempre abierto. Cada alumno tiene 1 h 30 min. Un solo intento. 5 preguntas, 10 puntos. Cada error resta 25 % de su valor.',
  );
  // Con una condición ya no está siempre abierto
  expect(summary(quiz, always, ['Se abre al terminar «Guía 1»'])).toMatch(
    /^Se abre al terminar «Guía 1»\. Cada alumno/,
  );
  expect(warnings(quiz, always)).toEqual({ fix: [], review: [] });
  expect(warnings(quiz, { opens_at: at(10), closes_at: at(11) }).fix[0]).toContain(
    'solo está abierto 1 h',
  );
  expect(warnings({ ...quiz, minutes: 5 }, always).review[0]).toContain('1.0 minutos por pregunta');
  expect(warnings(emptyQuiz, always).fix).toHaveLength(1);
});

it('arma preguntas al azar con las que hay por nivel', async () => {
  routes = {
    'GET /courses/c/exam-topics': data([
      {
        id: 'm',
        parent: null,
        depth: 0,
        unit: 'Física',
        title: 'Física',
        course: false,
        counts: {},
      },
      {
        id: 't',
        parent: 'm',
        depth: 1,
        unit: 'Física',
        title: 'Cinemática',
        course: false,
        counts: { 0: 2, 1: 4, 2: 9 },
      },
    ]),
  };
  let now = emptyQuiz;
  function Form() {
    const [value, setValue] = useState(emptyQuiz);
    now = value;
    return (
      <QuizFields
        courseId="c"
        value={value}
        onChange={setValue}
        errors={{}}
        window={{ opens_at: null, closes_at: null }}
      />
    );
  }
  render(<Form />);
  await userEvent.click(screen.getByRole('button', { name: 'Agregar preguntas al azar' }));
  // La madre cuenta también las de adentro, y se puede pedir sin ellas
  await screen.findByRole('option', { name: 'Física (15)' });
  await userEvent.selectOptions(screen.getByLabelText('De la categoría'), 'm');
  expect(screen.getByText('5 preguntas de «Física», 5 puntos.')).toBeVisible();
  await userEvent.click(screen.getByRole('checkbox', { name: 'También de las que tiene dentro' }));
  expect(screen.getByText('En «Física» hay 0: pides más de las que hay.')).toBeVisible();
  expect(now.picks[0]?.subs).toBe(false);
  await userEvent.click(screen.getByRole('checkbox', { name: 'También de las que tiene dentro' }));
  await userEvent.selectOptions(screen.getByLabelText('De la categoría'), 't');
  await userEvent.selectOptions(screen.getByLabelText('Nivel'), 'Nivel 2 (hay 9)');
  expect(now.picks).toEqual([{ topic: 't', subs: true, level: 2, count: 5, points: 1 }]);
  expect(screen.getByText(/5 preguntas, 5 puntos/)).toBeTruthy();
});

it('separa las categorías del curso y las del banco general, y pide los números de lo que se va a sacar', async () => {
  const topic = (id: string, title: string, course: boolean) => ({
    id,
    parent: null,
    depth: 0,
    unit: title,
    title,
    course,
    counts: { 0: 3 },
  });
  routes = {
    'GET /courses/c/exam-topics': data([topic('a', 'Ondas', true), topic('b', 'Física', false)]),
  };
  const show = (behaviour: QuizSettings['behaviour'], pick: string) => (
    <QuizFields
      courseId="c"
      value={{
        ...emptyQuiz,
        behaviour,
        picks: [{ topic: pick, level: null, count: 2, points: 1 }],
      }}
      onChange={() => undefined}
      errors={{}}
      window={{ opens_at: null, closes_at: null }}
    />
  );
  const view = render(show('DEFERRED', 'a'));
  const own = await screen.findByRole('group', { name: 'De este curso' });
  expect(within(own).getAllByRole('option')).toHaveLength(1);
  expect(screen.getByRole('group', { name: 'Del banco general' })).toHaveTextContent('Física (3)');
  // Una que aquí no tiene nada que sirva lo dice
  view.rerender(show('IMMEDIATE', 'z'));
  expect(await screen.findByText(/no tiene preguntas que sirvan aquí/)).toBeVisible();
});

const board = (): ExamState => ({
  opens_at: null,
  closes_at: null,
  minutes: 60,
  attempts: 1,
  has_code: true,
  max_exits: 3,
  students: [
    {
      id: 'ana',
      name: 'Ríos, Ana',
      attempts: 1,
      exception: null,
      last: {
        id: 'a1',
        number: 1,
        status: 'IN_PROGRESS',
        reason: null,
        finished_at: null,
        percent: null,
        answered: 2,
        total: 5,
        seconds_left: 600,
        exits: 1,
        cuts: 0,
      },
    },
    { id: 'beto', name: 'Soto, Beto', attempts: 0, exception: null, last: null },
  ],
});

it('el tablero dice cómo va cada quien, da más tiempo y cierra con motivo', async () => {
  const at = '/courses/c/exams/i';
  routes = {
    [`GET ${at}`]: data(board()),
    [`PUT ${at}/exceptions`]: data(board()),
    [`POST ${at}/attempts/a1/close`]: data(board()),
  };
  render(<ExamBoard courseId="c" itemId="i" />);
  const row = (await screen.findByRole('rowheader', { name: /Ana/ })).closest('tr') as HTMLElement;
  expect(within(row).getByText('Rindiendo')).toBeTruthy();
  expect(within(row).getByText('2 / 5')).toBeTruthy();
  expect(within(row).getByText('Quedan 10:00')).toBeTruthy();
  expect(within(row).getByText(/1 salida/)).toBeTruthy();
  await userEvent.click(screen.getByRole('checkbox', { name: 'Marcar a Soto, Beto' }));
  await userEvent.click(screen.getByRole('button', { name: 'Dar más tiempo (1)' }));
  const percent = screen.getByLabelText('Tiempo de más, en %');
  await userEvent.clear(percent);
  await userEvent.type(percent, '50');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(sent(`PUT ${at}/exceptions`)).toEqual([
    { student_ids: ['beto'], extra_percent: 50, extra_attempts: 0, closes_at: null, reason: '' },
  ]);
  await userEvent.click(screen.getByRole('button', { name: 'Cerrar el examen de Ríos, Ana' }));
  expect(screen.getByRole('button', { name: 'Sí, cerrarlo' })).toBeDisabled();
  await userEvent.type(screen.getByLabelText('Por qué lo cierras'), 'Cambio de turno');
  await userEvent.click(screen.getByRole('button', { name: 'Sí, cerrarlo' }));
  expect(sent(`POST ${at}/attempts/a1/close`)).toEqual([{ reason: 'Cambio de turno' }]);
});

const many = (n: number, over: (i: number) => object = () => ({})) =>
  Array.from({ length: n }, (_, i) => question(`p${String(i + 1)}`, i + 1, over(i))) as never;

it('con cien preguntas el mapa se achica, sigue diciendo cómo va cada una, y el resumen está arriba', async () => {
  running(
    {},
    {
      total: 100,
      questions: many(100, (i) =>
        i < 37 ? { answered: true } : i < 39 ? { answered: true, problem: 'Falta una parte.' } : {},
      ),
    },
  );
  render(<Quiz courseId="c" itemId="i" />);
  expect(await screen.findByText('37 respondidas · 2 incompletas · 61 en blanco')).toBeVisible();
  const map = within(screen.getByRole('navigation', { name: 'Preguntas' }));
  expect(map.getByRole('list')).toHaveClass('overflow-x-auto');
  // Sin color también se distinguen: llena, punteada o vacía
  const look = (name: string) => map.getByRole('button', { name }).className;
  expect(look('Pregunta 1 de 100, respondida')).toContain('bg-brand');
  expect(look('Pregunta 38 de 100, incompleta')).toContain('border-dashed');
  expect(look('Pregunta 40 de 100, sin responder')).not.toMatch(/bg-brand|border-dashed/);
  await userEvent.click(map.getByRole('button', { name: 'Ver todas' }));
  expect(map.getByRole('list')).toHaveClass('flex-wrap');
  await userEvent.click(map.getByRole('button', { name: 'Pregunta 40 de 100, sin responder' }));
  expect(screen.getByText('Pregunta p40')).toBeVisible();
});

it('hasta 30 el mapa queda como siempre; con todas en una página solo está el resumen', async () => {
  running({}, { total: 30, questions: many(30) });
  const view = render(<Quiz courseId="c" itemId="i" />);
  await screen.findByText('0 respondidas · 30 en blanco');
  expect(screen.queryByRole('button', { name: 'Ver todas' })).toBeNull();
  expect(screen.getByRole('navigation', { name: 'Preguntas' })).toBeVisible();
  view.unmount();
  running({ per_page: 0 });
  render(<Quiz courseId="c" itemId="i" />);
  expect(await screen.findByText('0 respondidas · 3 en blanco')).toBeVisible();
  expect(screen.queryByRole('navigation', { name: 'Preguntas' })).toBeNull();
  expect(screen.getByText('Pregunta r')).toBeVisible();
});

const form = (start: Partial<QuizSettings>, errors: Record<string, string> = {}) => {
  routes = {
    'GET /courses/c/exam-topics': data([]),
    'GET /courses/c/bank': data({ id: 'b', course_id: 'c', topics: [] }),
    'GET /banks/b/questions?status=PUBLISHED': () =>
      json({ data: [], meta: { total: 0, page: 1, pages: 1 } }),
  };
  const now = { value: { ...emptyQuiz, ...start } };
  function Form() {
    const [value, setValue] = useState(now.value);
    now.value = value;
    return (
      <QuizFields
        courseId="c"
        value={value}
        onChange={setValue}
        errors={errors}
        window={{ opens_at: null, closes_at: null }}
      />
    );
  }
  render(<Form />);
  return now;
};

it('el mensaje según la nota se escribe con el editor y conserva los textos de antes', async () => {
  const now = form({ bands: [{ from: 0, text: 'Repasa el capítulo 2' }] });
  await userEvent.click(screen.getByText('Más opciones'));
  const box = await screen.findByLabelText('Retroalimentación');
  expect(box.localName).toBe('textarea');
  expect(box).toHaveValue('Repasa el capítulo 2');
  await userEvent.type(box, ' **hoy**');
  expect(now.value.bands).toEqual([{ from: 0, text: 'Repasa el capítulo 2 **hoy**' }]);
});

it('al terminar y al volver, el mensaje según la nota sale con su formato', async () => {
  const message = 'Ánimo, **sigue**.\n\n[[imagen:11111111-1111-4111-8111-111111111111|Un sendero]]';
  running({}, { running: false, reason: null, percent: 40, message, questions: [] });
  render(<Quiz courseId="c" itemId="i" />);
  expect((await screen.findByText('sigue')).localName).toBe('strong');
  cleanup();
  routes = { [`GET ${path}`]: data(cover({}, { message: 'Sin formato', percent: 40 })) };
  render(<Quiz courseId="c" itemId="i" />);
  expect(await screen.findByText('Sin formato')).toBeVisible();
});

const picks = (...points: number[]) =>
  points.map((n, i) => ({
    id: `q${String(i)}`,
    kind: 'single',
    stem: `¿${String(i)}?`,
    points: n,
  }));

it('todas valen lo mismo: una sola casilla, y al apagarlo cada fila lleva la suya y la conserva al moverse', async () => {
  const now = form({ questions: picks(1, 1, 1) });
  expect(screen.getByRole('checkbox', { name: 'Todas valen lo mismo' })).toBeChecked();
  expect(screen.queryByLabelText(/^Puntos de la pregunta/)).toBeNull();
  await userEvent.clear(screen.getByLabelText('Puntos por pregunta'));
  await userEvent.type(screen.getByLabelText('Puntos por pregunta'), '2');
  expect(now.value.questions.map((x) => x.points)).toEqual([2, 2, 2]);

  await userEvent.click(screen.getByRole('checkbox', { name: 'Todas valen lo mismo' }));
  expect(screen.getByLabelText('Puntos de la pregunta 3')).toHaveValue(2);
  await userEvent.clear(screen.getByLabelText('Puntos de la pregunta 3'));
  await userEvent.type(screen.getByLabelText('Puntos de la pregunta 3'), '3');
  await userEvent.click(screen.getByRole('button', { name: 'Subir: ¿2?' }));
  expect(now.value.questions.map((x) => [x.id, x.points])).toEqual([
    ['q0', 2],
    ['q2', 3],
    ['q1', 2],
  ]);
  expect(screen.getByLabelText('Puntos de la pregunta 2')).toHaveValue(3);
});

it('uno que ya tenía puntajes distintos se abre con sus casillas, y arrepentirse no los pierde', async () => {
  const now = form(
    { questions: picks(1, 3, 2) },
    { 'graded.questions.1.points': 'Escribe un número.' },
  );
  const same = screen.getByRole('checkbox', { name: 'Todas valen lo mismo' });
  expect(same).not.toBeChecked();
  expect(screen.getByLabelText('Puntos de la pregunta 2')).toHaveValue(3);
  expect(screen.getByLabelText('Puntos de la pregunta 2')).toHaveAccessibleDescription(
    'Escribe un número.',
  );
  await userEvent.click(same);
  expect(now.value.questions.map((x) => x.points)).toEqual([1, 1, 1]);
  await userEvent.click(same);
  expect(now.value.questions.map((x) => x.points)).toEqual([1, 3, 2]);
});

it('el orden al azar y las preguntas por página están a la vista, y «Cómo lo rinde» es un atajo', async () => {
  const now = form({});
  const outside = (field: HTMLElement) => expect(field.closest('details')).toBeNull();
  outside(screen.getByRole('checkbox', { name: /orden al azar/ }));
  outside(screen.getByLabelText('Preguntas por página'));
  const mode = screen.getByLabelText('Cómo lo rinde el alumno');
  expect(mode).toHaveDisplayValue('Una por una, puede volver');
  await userEvent.selectOptions(mode, 'Una por una, sin volver');
  expect(now.value).toMatchObject({ per_page: 1, sequential: true });
  expect(screen.getByText(/Para un simulacro/)).toBeVisible();
  await userEvent.selectOptions(mode, 'Todas en una página');
  expect(now.value).toMatchObject({ per_page: 0, sequential: false });
  await userEvent.clear(screen.getByLabelText('Preguntas por página'));
  await userEvent.type(screen.getByLabelText('Preguntas por página'), '10');
  expect(mode).toHaveDisplayValue('Personalizado');
});
