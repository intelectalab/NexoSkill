import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { applyLevel } from '../theme/level';
import { CourseReview } from './CourseReview';
import type { CourseDraft, ReviewItem } from './coursesApi';
import { CreateCourse } from './CreateCourse';

const credits = {
  open: true,
  balance: 40,
  lots: [],
  tariff: { QUESTION: 1, SHORT: 2, MEDIUM: 3, LONG: 5, OUTLINE: 1 },
  used: 0,
  monthly: null,
  low_balance: 20,
  teacher_limit: 0,
  asked: false,
  movements: [],
};
const topic = (title: string, state: CourseDraft['topics'][number]['state'] = 'WAITING') => ({
  title,
  aim: '',
  state,
  problem: state === 'FAILED' ? 'La IA no respondió bien.' : null,
  questions: state === 'DONE' ? 3 : 0,
  discarded: 0,
});
const draft = (changes: Partial<CourseDraft> = {}): CourseDraft => ({
  id: 'd1',
  title: 'Reclamos',
  summary: '',
  example: false,
  brief: {
    audience: 'Nivel básico',
    level: 1,
    count: 2,
    length: 'SHORT',
    questions: 3,
    material: '',
  },
  stage: 'TOPICS',
  problem: null,
  topics: [topic('Escuchar'), topic('Resolver')],
  ...changes,
});

type Reply = [status: number, body: unknown];
let replies: Record<string, (body: Record<string, unknown>) => Reply>;
const sent: { at: string; body: Record<string, unknown> }[] = [];
beforeEach(() => {
  sent.length = 0;
  applyLevel('ACADEMY', true);
  history.replaceState(null, '', '/cursos/crear-con-ia');
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  replies = {
    'GET /ai/credits': () => [200, { data: credits }],
    'GET /ai/course': () => [200, { data: null }],
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
    const at = `${init.method ?? 'GET'} ${url.replace(/^.*\/api\/v1/, '')}`;
    const body =
      typeof init.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    sent.push({ at, body });
    const [status, answer] = replies[at]?.(body) ?? [404, { message: at }];
    return Promise.resolve(
      new Response(status === 204 ? null : JSON.stringify(answer), { status }),
    );
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const bodyOf = (at: string) => sent.find((s) => s.at === at)?.body;

it('dice el costo completo antes, deja corregir los temas y termina en un curso por revisar', async () => {
  replies['POST /ai/course'] = () => [201, { data: draft() }];
  replies['POST /ai/course/write'] = () => [
    200,
    {
      data: draft({
        stage: 'WRITING',
        topics: [topic('Escuchar bien', 'DONE'), topic('Cerrar', 'DONE')],
      }),
    },
  ];
  replies['POST /ai/course/finish'] = () => [201, { data: { course_id: 'c9' } }];
  render(<CreateCourse onClose={vi.fn()} />);
  fireEvent.change(await screen.findByLabelText('¿De qué trata el curso?'), {
    target: { value: 'Reclamos' },
  });
  // 1 por los temas + 4 temas de 3 + 5 preguntas
  screen.getByText(/El curso completo costará 33 créditos en total/);
  fireEvent.click(screen.getByRole('button', { name: 'Proponer temas' }));
  fireEvent.change(await screen.findByLabelText('Título del tema 1'), {
    target: { value: 'Escuchar bien' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Quitar el tema 2' }));
  fireEvent.click(screen.getByRole('button', { name: 'Agregar tema' }));
  fireEvent.change(screen.getByLabelText('Título del tema 2'), { target: { value: 'Cerrar' } });
  screen.getByText(/Son 2 temas con su lección y 3 preguntas cada uno\. Cuesta 10 créditos/);
  fireEvent.click(screen.getByRole('button', { name: 'Crear el contenido' }));
  await screen.findByText(/Tiene 2 temas\. Léelo antes de mostrarlo/);
  expect(bodyOf('POST /ai/course/write')?.topics).toEqual([
    { title: 'Escuchar bien', aim: '', from: 1 },
    { title: 'Cerrar', aim: '', from: null },
  ]);
  expect(sent.filter((s) => s.at === 'POST /ai/course/finish')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Revisar ahora' }));
  expect(location.pathname).toBe('/cursos/c9');
});

it('si un tema falla no lo crea solo: deja intentar el que falta o seguir sin él', async () => {
  replies['GET /ai/course'] = () => [
    200,
    {
      data: draft({ stage: 'WRITING', topics: [topic('Uno', 'DONE'), topic('Dos', 'FAILED')] }),
    },
  ];
  render(<CreateCourse onClose={vi.fn()} />);
  await screen.findByText('Listo, 3 preguntas');
  screen.getByText('No se pudo. No se cobró');
  screen.getByRole('button', { name: 'Intentar los que faltan' });
  screen.getByRole('button', { name: 'Crear el curso con 1 tema' });
  expect(sent.some((s) => s.at === 'POST /ai/course/finish')).toBe(false);
});

it('en un nido no pregunta nivel ni preguntas', async () => {
  applyLevel('KINDER', true);
  render(<CreateCourse onClose={vi.fn()} />);
  await screen.findByLabelText('Largo de cada cuento');
  expect(screen.queryByLabelText('Nivel')).toBeNull();
  expect(screen.queryByLabelText('Preguntas por tema')).toBeNull();
});

const quiz: ReviewItem = {
  id: 'r1',
  kind: 'QUIZ',
  title: 'Comprueba: Escuchar',
  section: 'Escuchar',
  checked: true,
  questions: [
    {
      kind: 'single',
      stem: '¿Qué haces?',
      explanation: 'x',
      doubt: 'Al resolverla aparte salió otra respuesta.',
      options: [
        { text: 'Escuchar', correct: true, why: '' },
        { text: 'Discutir', correct: false, why: 'y' },
      ],
    },
    { kind: 'tf', statement: 'Se escucha.', value: true, explanation: 'x', doubt: null },
  ],
};
function Host({ onAdded, onPublish }: { onAdded: () => void; onPublish: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <CourseReview
      courseId="c1"
      visible={false}
      open={open}
      onOpen={setOpen}
      onAdded={onAdded}
      onShow={onPublish}
    />
  );
}

it('lo creado se lee uno por uno, se corrige, y al final ofrece mostrar el curso', async () => {
  const [onAdded, onPublish] = [vi.fn(), vi.fn()];
  replies['GET /ai/courses/c1/review'] = () => [200, { data: [quiz] }];
  let tries = 0;
  replies['POST /ai/review/r1'] = () =>
    ++tries === 1
      ? [422, { message: 'x', errors: { 'questions.0': ['Marca la correcta.'] } }]
      : [204, null];
  render(<Host onAdded={onAdded} onPublish={onPublish} />);
  await screen.findByText('1 contenido creado con IA por revisar');
  fireEvent.click(screen.getByRole('button', { name: 'Revisar' }));
  const dialog = screen.getByRole('dialog');
  within(dialog).getByText('Al resolverla aparte salió otra respuesta.');
  fireEvent.click(within(dialog).getByLabelText('Es correcta la opción 2'));
  fireEvent.click(within(dialog).getByLabelText('Falso'));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Está bien, seguir' }));
  await screen.findByText('Marca la correcta.');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Quitar la pregunta 1' }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Está bien, seguir' }));
  await waitFor(() => expect(onAdded).toHaveBeenCalledOnce());
  const last = sent.filter((s) => s.at === 'POST /ai/review/r1').at(-1)?.body;
  expect(last?.questions).toMatchObject([{ kind: 'tf', value: false }]);
  await screen.findByText('Todo revisado');
  fireEvent.click(screen.getByRole('button', { name: 'Mostrar ahora' }));
  expect(onPublish).toHaveBeenCalledOnce();
});
