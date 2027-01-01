import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { QuizAttempt, QuizSettings } from '../grades/api';
import { modeOf } from '../grades/exam';
import { emptyQuiz, QuizFields } from '../grades/QuizFields';
import { Quiz } from '../grades/Quiz';
import { applyLevel } from '../theme/level';
import type { QuestionInput } from './api';
import { FaceFields } from './FaceFields';
import { kinds } from './kinds';
import type { AnyKind } from './kinds/define';
import { columnsOf, type Face, FaceContext, faceOf, PlainContext } from './presentation';
import { Preview } from './Preview';

let routes: Record<string, () => Response> = {};
let calls: { key: string; body: unknown }[] = [];
const data = (value: unknown) => () => new Response(JSON.stringify({ data: value }));
const done = () => new Response(null, { status: 204 });
const long = 'Una opción que pasa de las cuarenta letras permitidas';

beforeEach(() => {
  calls = [];
  routes = {};
  applyLevel('ACADEMY', false);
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

const prompt = (...options: string[]) => ({
  stem: '¿Capital del Perú?',
  options: options.map((text, i) => ({ id: String(i), text })),
});
function show(options: string[], face: Partial<Face> = {}, kinder = false) {
  const { Answer } = kinds.single as AnyKind;
  const onChange = vi.fn();
  render(
    <PlainContext value={kinder}>
      <FaceContext value={faceOf(face)}>
        <Answer
          prompt={prompt(...options)}
          value={null}
          onChange={onChange}
          disabled={false}
          discarded={[]}
        />
      </FaceContext>
    </PlainContext>,
  );
  return { box: screen.getByRole('group').className, onChange };
}
const four = ['Lima', 'Cusco', 'Puno', 'Ica'];
const badge = (at: number) => screen.getByText(String.fromCharCode(65 + at)).className;

it('cuatro cortas van de a dos; con una larga, sola pasa a lista', () => {
  expect(show(four).box).toContain('calc(50%');
  cleanup();
  expect(show([...four.slice(1), long]).box).not.toContain('grid-cols');
  // Con otra cantidad sigue como estaba
  expect(columnsOf('GRID', 5, false)).toBe('grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]');
});

it('la maqueta que eligió el docente manda sobre el largo', () => {
  expect(show([...four.slice(1), long], { layout: 'GRID' }).box).toContain('grid-cols');
  cleanup();
  expect(show(four, { layout: 'LIST' }).box).not.toContain('grid-cols');
});

it('en «Vivo» cada opción tiene su color y su letra; en «Sobrio», el de siempre', () => {
  show(four, { style: 'VIVID' });
  expect(new Set([0, 1, 2, 3].map((i) => badge(i))).size).toBe(4);
  cleanup();
  show(four);
  expect(new Set([0, 1, 2, 3].map((i) => badge(i))).size).toBe(1);
  expect(badge(0)).toContain('peer-checked:bg-brand');
});

it('en kinder no cambia nada', () => {
  const before = show(four, {}, true).box;
  const letter = badge(0);
  cleanup();
  expect(show(four, { layout: 'TILES', style: 'INTENSE' }, true).box).toBe(before);
  expect(badge(0)).toBe(letter);
  expect(before).not.toContain('grid-cols');
});

it('responde lo mismo en las cuatro maquetas', async () => {
  for (const layout of ['AUTO', 'TILES', 'GRID', 'LIST'] as const) {
    const { onChange } = show(four, { layout, style: 'INTENSE' });
    await userEvent.click(screen.getByRole('radio', { name: /Cusco/ }));
    expect(onChange).toHaveBeenCalledWith({ selected: '1' });
    cleanup();
  }
});

it('avisa si la maqueta no le cabe, y aun así la deja', async () => {
  routes['POST /courses/c/question-options'] = data([{ kind: 'single', ...prompt('Sí', long) }]);
  function Form() {
    const [face, setFace] = useState(faceOf(null));
    return (
      <FaceFields
        courseId="c"
        picked={[
          { id: 'q1', kind: 'single' },
          { id: 'q2', kind: 'numeric' },
        ]}
        value={face}
        onChange={(next) => setFace({ ...face, ...next })}
      />
    );
  }
  render(<Form />);
  const asked = () => calls.filter((c) => c.key.startsWith('POST'));
  expect(asked()).toHaveLength(0);
  await userEvent.click(screen.getByRole('radio', { name: 'En columnas' }));
  await screen.findByText(/^1 pregunta tiene opciones largas/);
  expect(screen.getByRole('radio', { name: 'En columnas' })).toBeChecked();
  expect(asked()[0]?.body).toEqual({ question_ids: ['q1'] });
  await userEvent.click(screen.getByRole('radio', { name: 'En lista' }));
  expect(screen.queryByText(/opciones largas/)).toBeNull();
});

const input: QuestionInput = {
  kind: 'single',
  stem: '¿Capital del Perú?',
  hint: '',
  explanation: '',
  content: {},
  case: '',
  figures: [],
};
const look = (face: Partial<Face> = {}) =>
  render(
    <FaceContext value={faceOf(face)}>
      <Preview input={input} prompt={prompt(...four)} seed={1} onClose={() => undefined} />
    </FaceContext>,
  );

it('«Así la ve el alumno» compara estilos, y el aspecto solo si se usa más de uno', async () => {
  routes['GET /course-looks'] = data([]);
  look({ style: 'VIVID' });
  const style = screen.getByLabelText('Estilo');
  expect(style).toHaveValue('VIVID');
  await waitFor(() => expect(calls.map((c) => c.key)).toContain('GET /course-looks'));
  expect(screen.queryByLabelText('Aspecto')).toBeNull();
  await userEvent.selectOptions(style, 'Vivo intenso');
  expect(document.querySelector('[data-face="INTENSE"]')).not.toBeNull();
  cleanup();

  routes['GET /course-looks'] = data(['CENTER']);
  look();
  const levels = await screen.findByLabelText('Aspecto');
  expect([...(levels as HTMLSelectElement).options].map((o) => o.value)).toEqual([
    'ACADEMY',
    'CENTER',
  ]);
  screen.getByText(/^El aspecto cambia según el nivel del curso/);
});

it('en «Vivo intenso» el veredicto ocupa la pantalla y se va con una tecla; en «Sobrio» no sale', async () => {
  routes['GET /course-looks'] = data([]);
  routes['POST /questions/preview'] = data({
    kind: 'single',
    prompt: prompt(...four),
    result: {
      state: 'CORRECT',
      fraction: 1,
      feedback: [],
      explanation: '',
      solution: { selected: '0' },
    },
  });
  for (const style of ['INTENSE', 'PLAIN'] as const) {
    look({ style });
    await userEvent.click(screen.getByRole('radio', { name: /Lima/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Comprobar' }));
    if (style === 'INTENSE') {
      within(await screen.findByTestId('verdict')).getByText('¡Correcto!');
      await userEvent.keyboard('a');
    } else await screen.findByText('¡Correcto!');
    expect(screen.queryByTestId('verdict')).toBeNull();
    cleanup();
  }
});

function Form({ start = {} }: { start?: Partial<QuizSettings> }) {
  const [value, setValue] = useState<QuizSettings>({ ...emptyQuiz, ...start });
  return (
    <>
      <QuizFields
        courseId="c"
        value={value}
        onChange={setValue}
        errors={{}}
        window={{ opens_at: null, closes_at: null }}
      />
      <output>{modeOf(value)}</output>
    </>
  );
}

it('cómo se rinde va antes que la lista de preguntas, y el tiempo por pregunta solo si no se vuelve', async () => {
  const questions = Array.from({ length: 100 }, (_, i) => ({
    id: String(i),
    kind: 'single',
    stem: `Pregunta número ${String(i)}`,
    points: 1,
  }));
  render(<Form start={{ questions }} />);
  const mode = screen.getByLabelText('Cómo lo rinde el alumno');
  const first = screen.getByText('Pregunta número 0');
  expect(mode.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const pages = screen.getByLabelText('Preguntas por página');
  await userEvent.clear(pages);
  await userEvent.type(pages, '5');
  expect(mode).toHaveValue('OTHER');
  expect(screen.queryByLabelText(/^Segundos para cada pregunta/)).toBeNull();
  await userEvent.selectOptions(mode, 'Una por una, sin volver');
  await userEvent.type(screen.getByLabelText(/^Segundos para cada pregunta/), '30');
  screen.getByText(/Hay 30 segundos para cada pregunta/);
});

const base = '/learn/courses/c/quizzes/i';
const attempt = (page: number, left: number): Partial<QuizAttempt> => ({
  id: 'a',
  number: 1,
  running: true,
  reason: null,
  answers_shown: false,
  answers: 'END',
  percent: null,
  seconds_left: null,
  question_left: left,
  grace: false,
  rules: {
    behaviour: 'DEFERRED',
    per_page: 1,
    sequential: true,
    expired: 'SUBMIT',
    wrong_penalty: 0,
    partial: true,
    max_exits: null,
    question_seconds: 30,
  },
  page,
  exits: 0,
  total: 2,
  questions: [
    {
      id: `q${String(page)}`,
      kind: 'single',
      points: 1,
      position: page,
      prompt: prompt(...four),
      response: null,
      answered: false,
      problem: null,
    },
  ],
});
const cover = {
  questions: 2,
  minutes: null,
  policy: 'BEST',
  attempts_max: 1,
  attempts_left: 0,
  answers: 'END',
  closes_at: null,
  closed: false,
  open: 'a',
  percent: null,
  message: null,
  needs_code: false,
  outside: false,
  next_at: null,
  attempts: [],
  rules: { ...attempt(1, 0).rules, grace: null, extra: false },
};

it('al acabarse el tiempo de la pregunta pasa sola a la siguiente, y en la última entrega', async () => {
  let page = 1;
  let running = true;
  routes[`GET ${base}`] = () => data({ ...cover, open: running ? 'a' : null })();
  routes[`GET ${base}/attempts/a`] = () =>
    data(running ? attempt(page, 0) : { ...attempt(page, 0), running: false, questions: [] })();
  routes['POST /quiz-attempts/a/advance'] = () => {
    page = 2;
    return done();
  };
  routes['POST /quiz-attempts/a/finish'] = () => {
    running = false;
    return done();
  };
  render(<Quiz courseId="c" itemId="i" />);
  await screen.findByText(/^Tu resultado|^Resultado/, {}, { timeout: 3000 });
  const did = calls.filter((c) => c.key.startsWith('POST'));
  expect(did.map((c) => c.key)).toEqual([
    'POST /quiz-attempts/a/advance',
    'POST /quiz-attempts/a/finish',
  ]);
  expect(did[0]?.body).toEqual({ from: 1 });
});

it('muestra lo que queda para la pregunta', async () => {
  routes[`GET ${base}`] = data(cover);
  routes[`GET ${base}/attempts/a`] = data(attempt(1, 25));
  render(<Quiz courseId="c" itemId="i" />);
  expect(await screen.findByRole('timer', { name: 'Tiempo para esta pregunta' })).toHaveTextContent(
    '25',
  );
});
