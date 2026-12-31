import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { PLAIN, TemplateContext } from '../../template';
import { LimitsPage } from './LimitsPage';
import { StaffChat } from './StaffChat';
import { StudentChat } from './StudentChat';

type Reply = [status: number, body: unknown];
let replies: Record<string, () => Reply>;
const sent: { at: string; body: Record<string, unknown> }[] = [];
const turn = (over: object) => ({
  id: 't1',
  state: 'DONE',
  asked: '¿Qué es una capital?',
  text: 'Es la **sede** del gobierno.',
  questions: null,
  ...over,
});
const student = (over: object = {}) => ({
  data: { open: true, exam: false, left: 3, limit: 20, turns: [], ...over },
});
const limits = {
  chat_on: true,
  student_rules: '',
  lists: [
    { course_id: null, category_id: null, words: ['apuestas'] },
    { course_id: 'c1', category_id: null, words: ['muerte'] },
  ],
  risk: ['quiero morir'],
  support: 'Habla con alguien.',
  alert_to: [],
  staff: [{ id: 'p1', name: 'Rosa Díaz' }],
  courses: [{ id: 'c1', title: 'Primaria' }],
  categories: [{ id: 'k1', name: 'Salud' }],
};

beforeEach(() => {
  // El navegador de las pruebas no abre ventanas
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  sessionStorage.clear();
  sent.length = 0;
  replies = {
    'GET /ai/tutor/chat/c1': () => [200, student()],
    'GET /ai/limits': () => [200, { data: limits }],
    'GET /ai/alerts': () => [
      200,
      {
        data: [
          {
            id: 'a1',
            student: 'Ana Prueba',
            course: 'Historia',
            at: '2026-12-30T15:00:00Z',
            told: ['Rosa Díaz'],
          },
        ],
      },
    ],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, options: RequestInit) => {
      const at = `${options.method ?? 'GET'} ${url.replace(/^.*\/api\/v1/, '')}`;
      const body = (typeof options.body === 'string' ? JSON.parse(options.body) : {}) as Record<
        string,
        unknown
      >;
      sent.push({ at, body });
      const [status, data] = replies[at]?.() ?? [404, {}];
      return Promise.resolve(
        new Response(status === 204 ? null : JSON.stringify(data), { status }),
      );
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const inside = (what: React.ReactNode, ai = true) =>
  render(<TemplateContext value={{ ...PLAIN, ai }}>{what}</TemplateContext>);
const openIt = async () =>
  userEvent.click(await screen.findByRole('button', { name: 'Pregúntale a la IA' }));

it('sin IA, o con el chat apagado, el alumno no ve nada', async () => {
  const { container } = inside(<StudentChat course="c1" />, false);
  expect(container).toBeEmptyDOMElement();
  expect(sent).toHaveLength(0);
  cleanup();
  replies['GET /ai/tutor/chat/c1'] = () => [200, { data: { open: false } }];
  const { container: off } = inside(<StudentChat course="c1" />);
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(off).toBeEmptyDOMElement();
});

it('conversa: se envía con Enter, espera la respuesta y dice cuántas quedan', async () => {
  inside(<StudentChat course="c1" />);
  await openIt();
  expect(screen.getByText('Te quedan 3 mensajes este mes.')).toBeInTheDocument();
  replies['POST /ai/tutor/chat/c1'] = () => [201, { data: turn({ state: 'WAITING', text: null }) }];
  replies['GET /ai/tutor/chat/c1'] = () => [200, student({ left: 2, turns: [turn({})] })];
  await userEvent.type(screen.getByLabelText('Tu mensaje'), '¿Qué es una capital?{Enter}');
  expect(await screen.findByText('sede')).toBeInTheDocument();
  expect(await screen.findByText('Te quedan 2 mensajes este mes.')).toBeInTheDocument();
  expect(sent.find((s) => s.at.startsWith('POST'))?.body).toMatchObject({
    message: '¿Qué es una capital?',
  });
  expect(screen.getByLabelText('Tu mensaje')).toHaveValue('');

  replies['DELETE /ai/tutor/chat/c1'] = () => [204, null];
  await userEvent.click(screen.getByRole('button', { name: 'Empezar de nuevo' }));
  await waitFor(() => expect(screen.queryByText('sede')).toBeNull());
});

it('ante una señal de riesgo muestra el mensaje de apoyo y dice que se avisó', async () => {
  inside(<StudentChat course="c1" />);
  await openIt();
  replies['POST /ai/tutor/chat/c1'] = () => [
    201,
    { data: turn({ state: 'SUPPORT', asked: 'x', text: 'Habla hoy con un adulto.' }) },
  ];
  await userEvent.type(screen.getByLabelText('Tu mensaje'), 'x{Enter}');
  const said = await screen.findByRole('alert');
  expect(said).toHaveTextContent('Habla hoy con un adulto.');
  expect(said).toHaveTextContent('Avisamos a una persona de tu institución');
});

it('en un examen o sin mensajes lo dice, y no deja escribir', async () => {
  replies['GET /ai/tutor/chat/c1'] = () => [200, student({ exam: true })];
  inside(<StudentChat course="c1" />);
  await openIt();
  expect(screen.getByText(/Tienes un examen o simulacro abierto/)).toBeInTheDocument();
  expect(screen.queryByLabelText('Tu mensaje')).toBeNull();
  cleanup();
  replies['GET /ai/tutor/chat/c1'] = () => [200, student({ left: 0, limit: 5 })];
  inside(<StudentChat course="c1" />);
  await openIt();
  expect(screen.getByText('Ya usaste tus 5 ayudas con IA de este mes.')).toBeInTheDocument();
});

it('quien enseña ve lo que cuesta, y las preguntas que propone se preparan en el banco', async () => {
  replies['GET /ai/staff-chat/c1'] = () => [
    200,
    {
      data: {
        open: true,
        cost: 1,
        turns: [turn({ questions: { topic: 'Capitales', level: 3, count: 6 } })],
      },
    },
  ];
  replies['GET /courses/c1/bank'] = () => [
    200,
    { data: { id: 'b1', topics: [{ id: 'x1', title: 'capitales', unit: 'Geo' }] } },
  ];
  replies['GET /ai/credits'] = () => [
    200,
    { data: { open: true, balance: 10, tariff: { QUESTION: 1 }, teacher_limit: 0, used: 0 } },
  ];
  inside(<StaffChat course="c1" />);
  await userEvent.click(screen.getByRole('button', { name: 'Preguntarle a la IA' }));
  expect(await screen.findByText(/Cada respuesta usa 1 crédito/)).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole('button', { name: 'Preparar 6 preguntas de «Capitales»' }),
  );
  expect(await screen.findByLabelText('Cantidad')).toHaveValue('6');
  expect(screen.getByLabelText('Categoría')).toHaveValue('x1');
});

it('la institución guarda sus palabras por curso, y ve los avisos sin lo que se escribió', async () => {
  inside(<LimitsPage admin />);
  expect(await screen.findByText('Ana Prueba')).toBeInTheDocument();
  expect(screen.getByText('Se avisó a Rosa Díaz.')).toBeInTheDocument();
  expect(screen.getByText(/no una garantía/)).toBeInTheDocument();
  expect(await screen.findByLabelText('Dónde')).toHaveValue('c:c1');
  await userEvent.type(screen.getByLabelText('En todos los cursos'), '\njuegos de azar\n');
  await userEvent.click(screen.getByLabelText('Rosa Díaz'));
  replies['PUT /ai/limits'] = () => [200, { data: { ...limits, alert_to: ['p1'] } }];
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByText('Guardado.')).toBeInTheDocument();
  expect(sent.find((s) => s.at === 'PUT /ai/limits')?.body).toEqual({
    student_rules: '',
    support: 'Habla con alguien.',
    risk: ['quiero morir'],
    alert_to: ['p1'],
    lists: [
      { course_id: null, category_id: null, words: ['apuestas', 'juegos de azar'] },
      { course_id: 'c1', category_id: null, words: ['muerte'] },
    ],
  });
});

it('a un docente avisado le quedan solo sus avisos', async () => {
  inside(<LimitsPage admin={false} />);
  expect(await screen.findByText('Ana Prueba')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull();
  expect(sent.map((s) => s.at)).toEqual(['GET /ai/alerts']);
});
