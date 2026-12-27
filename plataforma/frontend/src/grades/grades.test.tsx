import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Book, ExamRules, LearnerTask, QuizAttempt, QuizCover, Weights } from './api';
import { GradeBook, sheet } from './GradeBook';
import { CourseGrades } from './MyGrades';
import { Quiz } from './Quiz';
import { Task } from './Task';
import { OpenAnswers, ToGrade } from './ToGrade';
import { shareOf } from './Weights';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const data = (value: unknown) => () => json({ data: value });
const first = (list: HTMLElement[]) => list[0] as HTMLElement;
let routes: Record<string, () => Response>;
const calls: { key: string; body: unknown }[] = [];
const sent = (key: string) => calls.filter((c) => c.key === key).map((c) => c.body);

beforeEach(() => {
  calls.length = 0;
  window.scrollTo = () => undefined;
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
  vi.unstubAllGlobals();
});

const path = '/learn/courses/c/quizzes/i';
const rules: ExamRules = {
  behaviour: 'DEFERRED',
  per_page: 1,
  sequential: false,
  expired: 'SUBMIT',
  wrong_penalty: 0,
  partial: true,
  max_exits: null,
};
const cover = (over: Partial<QuizCover> = {}): QuizCover => ({
  questions: 2,
  minutes: 30,
  policy: 'BEST',
  attempts_max: 1,
  attempts_left: 0,
  answers: 'END',
  closes_at: null,
  closed: false,
  open: 'a',
  percent: null,
  attempts: [],
  message: null,
  rules: { ...rules, grace: null, extra: false },
  needs_code: false,
  outside: false,
  next_at: null,
  ...over,
});
const question = (id: string, position: number, over = {}) => ({
  id,
  kind: 'short_text',
  points: 2,
  position,
  prompt: { stem: `Enunciado ${id}`, max_length: 80 },
  response: null,
  answered: false,
  problem: null,
  ...over,
});
const attempt = (over: Partial<QuizAttempt> = {}): QuizAttempt => ({
  id: 'a',
  number: 1,
  running: true,
  reason: null,
  answers_shown: false,
  answers: 'END',
  percent: null,
  seconds_left: 1800,
  grace: false,
  rules,
  page: null,
  exits: 0,
  total: 2,
  questions: [question('p', 1, { response: { text: 'Lima' }, answered: true }), question('q', 2)],
  ...over,
});

it('al recargar sigue el intento a medias, con lo que ya había escrito', async () => {
  routes = { [`GET ${path}`]: data(cover()), [`GET ${path}/attempts/a`]: data(attempt()) };
  render(<Quiz courseId="c" itemId="i" />);
  expect(await screen.findByDisplayValue('Lima')).toBeInTheDocument();
  expect(screen.getByRole('timer')).toHaveTextContent('30:00');
  expect(screen.getByRole('button', { name: 'Pregunta 1 de 2, respondida' })).toHaveAttribute(
    'aria-current',
    'step',
  );
});

it('guarda solo, avisa cuántas faltan y entrega después de guardar lo último', async () => {
  let running = true;
  routes = {
    [`GET ${path}`]: () =>
      json({ data: running ? cover() : cover({ open: null, attempts_left: 0 }) }),
    [`GET ${path}/attempts/a`]: () =>
      json({
        data: running
          ? attempt()
          : attempt({ running: false, percent: 50, seconds_left: null, questions: [] }),
      }),
    'PUT /quiz-attempts/a/questions/q': data({ answered: true, problem: null, seconds_left: 900 }),
    'POST /quiz-attempts/a/finish': () => {
      running = false;
      return new Response(null, { status: 204 });
    },
  };
  render(<Quiz courseId="c" itemId="i" />);
  await userEvent.click(await screen.findByRole('button', { name: 'Terminar y entregar' }));
  expect(screen.getByText('Te falta 1 pregunta. Si entregas así, vale cero.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Seguir respondiendo' }));

  await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
  await userEvent.type(screen.getByRole('textbox'), 'Cusco');
  // Entrega antes de que pase la espera del guardado: igual va primero lo escrito
  await userEvent.click(first(screen.getAllByRole('button', { name: 'Terminar y entregar' })));
  await userEvent.click(screen.getByRole('button', { name: 'Sí, entregar' }));

  expect(await screen.findByText('50 % bien')).toBeInTheDocument();
  const order = calls.map((c) => c.key).filter((k) => k.startsWith('PUT') || k.startsWith('POST'));
  expect(order.at(-1)).toBe('POST /quiz-attempts/a/finish');
  expect(sent('PUT /quiz-attempts/a/questions/q').at(-1)).toEqual({ response: { text: 'Cusco' } });
});

it('si no hay red, avisa que no se guardó y no entrega a medias', async () => {
  routes = { [`GET ${path}`]: data(cover()), [`GET ${path}/attempts/a`]: data(attempt()) };
  render(<Quiz courseId="c" itemId="i" />);
  await userEvent.type(await screen.findByDisplayValue('Lima'), '!');
  expect(await screen.findByText(/Sin guardar/, {}, { timeout: 2000 })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Terminar y entregar' }));
  await userEvent.click(screen.getByRole('button', { name: 'Sí, entregar' }));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(sent('POST /quiz-attempts/a/finish')).toHaveLength(0);
});

it('al acabarse el tiempo entrega solo', async () => {
  let running = true;
  routes = {
    [`GET ${path}`]: () => json({ data: cover({ open: running ? 'a' : null }) }),
    [`GET ${path}/attempts/a`]: () =>
      json({
        data: running
          ? attempt({ seconds_left: 1 })
          : attempt({ running: false, reason: 'TIME', percent: 50, questions: [] }),
      }),
    'POST /quiz-attempts/a/finish': () => {
      running = false;
      return new Response(null, { status: 204 });
    },
  };
  render(<Quiz courseId="c" itemId="i" />);
  expect(
    await screen.findByText('Se entregó al acabarse el tiempo.', {}, { timeout: 3000 }),
  ).toBeInTheDocument();
  expect(sent('POST /quiz-attempts/a/finish')).toHaveLength(1);
});

const work = (over: Partial<LearnerTask> = {}): LearnerTask => ({
  text: 'Escribe un ensayo',
  due_at: null,
  late: 'NO',
  penalty: 0,
  allow_text: true,
  allow_file: false,
  types: [],
  max_files: 1,
  max_mb: 5,
  criteria: ['Usa fuentes'],
  by_team: false,
  files: [],
  extended: false,
  team: null,
  can_submit: true,
  is_late: false,
  work: null,
  ...over,
});

it('la tarea se entrega, y ya calificada muestra la nota y el comentario', async () => {
  routes = {
    'GET /learn/courses/c/tasks/i': data(work()),
    'PUT /learn/courses/c/tasks/i': data(
      work({
        can_submit: false,
        work: {
          status: 'GRADED',
          text: 'Mi texto',
          files: [],
          submitted_at: '2027-01-02T10:00:00Z',
          late_days: 1,
          feedback: 'Cita mejor',
          marks: [{ name: 'Usa fuentes', met: true, levels: [], chosen: null }],
          grade: '14.4 de 20',
          without_penalty: '16 de 20',
        },
      }),
    ),
  };
  render(<Task courseId="c" itemId="i" />);
  await userEvent.type(await screen.findByLabelText('Tu respuesta'), 'Mi texto');
  await userEvent.click(screen.getByRole('button', { name: 'Entregar' }));
  expect(await screen.findByText('14.4 de 20')).toBeInTheDocument();
  expect(screen.getByText('Antes del descuento por atraso: 16 de 20')).toBeInTheDocument();
  expect(screen.getByText('Cita mejor')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Entregar/ })).toBeNull();
  expect(sent('PUT /learn/courses/c/tasks/i')).toEqual([
    { text: 'Mi texto', file_ids: [], submit: true },
  ]);
});

const person = { id: 's', first_name: 'Ana', last_name: 'Quispe', email: null, code: null };

it('sin entregas, «Por calificar» lo dice', async () => {
  routes = { 'GET /to-grade': data([]) };
  render(<ToGrade />);
  expect(await screen.findByText(/Estás al día/)).toBeInTheDocument();
});

it('marcar criterios propone los puntos, y el docente oye la grabación', async () => {
  const answer = (id: string, response: object) => ({
    id,
    kind: 'essay',
    prompt: { stem: 'Opina' },
    response,
    model: '',
    max: 5,
    released: false,
    points: null,
    comment: '',
    criteria: [
      { id: `${id}1`, text: 'Se entiende', points: 2, met: false },
      { id: `${id}2`, text: 'Concluye', points: 3, met: false },
    ],
  });
  routes = {
    'GET /answer-reviews/r': data({
      id: 'r',
      title: 'Práctica',
      student: person,
      attempt: 1,
      at: '2027-01-02T10:00:00Z',
      percent: null,
      answers: [answer('x', { text: 'Creo que sí' }), answer('y', { recording: 'voz' })],
    }),
    'GET /recordings/voz': data({ url: 'https://a.test/voz' }),
    'POST /answer-reviews/r': data({}),
    'GET /to-grade': data([]),
  };
  render(<OpenAnswers id="r" />);
  expect(await screen.findByText('Creo que sí')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Oír la grabación' }));
  expect(await screen.findByLabelText('Su respuesta')).toHaveAttribute('src', 'https://a.test/voz');

  const points = screen.getAllByLabelText('Puntos, de 0 a 5');
  await userEvent.click(first(screen.getAllByLabelText('Concluye (3 puntos)')));
  expect(points[0]).toHaveValue(3);
  await userEvent.type(first(points.slice(1)), '4.5');
  await userEvent.click(screen.getByRole('button', { name: 'Poner nota y seguir' }));
  await waitFor(() =>
    expect(sent('POST /answer-reviews/r')).toEqual([
      {
        reason: '',
        answers: [
          { id: 'x', points: 3, comment: '', met: ['x2'] },
          { id: 'y', points: 4.5, comment: '', met: [] },
        ],
      },
    ]),
  );
});

it('cambiar una nota pide el motivo y muestra los cambios anteriores', async () => {
  const book = (shown: string): Book => ({
    published: true,
    scale: { letters: [], max: 20, pass: '10.5 de 20' },
    items: [{ id: 'i', type: 'TASK', title: 'Ensayo', share: 100, substitute: false }],
    students: [
      {
        ...person,
        final: { shown, passes: true },
        cells: { i: { shown, input: '12', passes: true, state: 'DONE', changed: false } },
        notes: {},
      },
    ],
  });
  routes = {
    'GET /courses/c/grades': data(book('12 de 20')),
    'GET /courses/c/grades/s/i/history': data([
      { at: '2027-01-02T10:00:00Z', by: 'Rosa', reason: 'Sumé mal', from: '10 de 20', to: null },
    ]),
    'PUT /courses/c/grades/s/i': () =>
      json({ errors: { reason: ['Escribe por qué cambias la nota.'] } }, 422),
  };
  // Para Excel va el número solo
  expect(sheet(book('12.5 de 20'))).toContain('"Quispe";"Ana";"12.5";"12.5"');
  render(<GradeBook courseId="c" />);
  await userEvent.click(
    await screen.findByRole('button', { name: 'Ana Quispe, Ensayo: 12 de 20' }),
  );
  const dialog = within(screen.getByRole('dialog'));
  expect(await dialog.findByText('10 de 20 → nota original')).toBeInTheDocument();
  await userEvent.clear(dialog.getByLabelText('Nota nueva'));
  await userEvent.type(dialog.getByLabelText('Nota nueva'), '15');
  await userEvent.click(dialog.getByRole('button', { name: 'Cambiar nota' }));
  expect(await dialog.findByText('Escribe por qué cambias la nota.')).toBeInTheDocument();

  routes['PUT /courses/c/grades/s/i'] = data(book('15 de 20'));
  await userEvent.type(dialog.getByLabelText('Motivo'), 'Punto extra');
  await userEvent.click(dialog.getByRole('button', { name: 'Cambiar nota' }));
  expect(await screen.findByText('Nota guardada.')).toBeInTheDocument();
  expect(sent('PUT /courses/c/grades/s/i').at(-1)).toEqual({ grade: '15', reason: 'Punto extra' });
});

it('el alumno ve su promedio y qué necesita para aprobar', async () => {
  routes = {
    'GET /learn/courses/c/grades': data({
      id: 'c',
      title: 'Historia',
      final: { shown: '10 de 20', percent: 50, passes: false },
      zero: false,
      pass: '10.5 de 20',
      needed: { state: 'NEEDS', grade: '11 de 20' },
      items: [
        {
          id: 'i',
          type: 'QUIZ',
          title: 'Práctica',
          group: null,
          share: 50,
          substitute: false,
          state: 'DONE',
          grade: '10 de 20',
          note: null,
        },
        {
          id: 'j',
          type: 'TASK',
          title: 'Ensayo',
          group: null,
          share: 50,
          substitute: false,
          state: 'REVIEW',
          grade: null,
          note: null,
        },
      ],
    }),
  };
  render(<CourseGrades id="c" />);
  expect(
    await screen.findByText('Para aprobar necesitas al menos 11 de 20 en todo lo que falta.'),
  ).toBeInTheDocument();
  expect(screen.getByText('Todavía no alcanza para aprobar')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Ensayo.*Por calificar/ })).toHaveAttribute(
    'href',
    '/cursos/c/j',
  );
});

it('el peso que se ve es el que se aplica', () => {
  const item = (id: string, weight: number, group: string | null = null, substitute = false) =>
    ({ id, type: 'QUIZ', title: id, weight, group, substitute, replaces: null }) as const;
  const base: Weights = {
    mode: 'SINGLE',
    pending: 'EXCLUDE',
    round: false,
    scale_id: null,
    groups: [],
    items: [item('a', 10), item('b', 30), item('s', 0, null, true)],
    substitute_rule: 'LOWEST',
    can_set_substitute: true,
  };
  expect(['a', 'b', 's'].map((id) => shareOf(base, id))).toEqual([25, 75, 0]);
  const group = (id: string, weight: number) => ({ id, name: id, weight, drop_lowest: 0 });
  // Un grupo vacío no reparte
  const grouped: Weights = {
    ...base,
    mode: 'GROUPED',
    groups: [group('g', 40), group('h', 40), group('vacio', 20)],
    items: [item('a', 10, 'g'), item('b', 30, 'g'), item('c', 5, 'h')],
  };
  expect(['a', 'b', 'c'].map((id) => shareOf(grouped, id))).toEqual([12.5, 37.5, 50]);
});
