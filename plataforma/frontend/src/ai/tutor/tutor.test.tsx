import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { PLAIN, TemplateContext } from '../../template';
import { CreditsPage } from '../CreditsPage';
import { OwnKey } from '../OwnKey';
import { AskHelp } from './AskHelp';

type Reply = [status: number, body: unknown];
let replies: Record<string, () => Reply>;
const sent: { at: string; body: Record<string, unknown> }[] = [];
const count = (at: string) => sent.filter((s) => s.at === at).length;

const credits = {
  open: true,
  own: false,
  balance: 10,
  lots: [],
  tariff: { QUESTION: 1, SHORT: 2, MEDIUM: 3, LONG: 5, OUTLINE: 1 },
  used: 3,
  monthly: null,
  low_balance: 20,
  teacher_limit: 0,
  asked: false,
  people: [],
  requests: [],
  helps: { can: true, on: false, limit: 20, used: 0, students: 0 },
  movements: [],
};

beforeEach(() => {
  sessionStorage.clear();
  sent.length = 0;
  replies = {
    'GET /ai/tutor': () => [200, { data: { open: true, exam: false, left: 3, limit: 20 } }],
    'POST /ai/tutor': () => [201, { data: { id: 'j1' } }],
    'GET /ai/tutor/jobs/j1': () => [
      200,
      { data: { id: 'j1', done: true, problem: null, text: 'Piensa en el **denominador**.' } },
    ],
    'GET /ai/credits': () => [200, { data: credits }],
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
      return Promise.resolve(new Response(JSON.stringify(data), { status }));
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const help = (ai = true) =>
  render(
    <TemplateContext value={{ ...PLAIN, ai }}>
      <AskHelp order={{ task: 'EXPLAIN', question: 'q1' }} />
    </TemplateContext>,
  );
const page = () =>
  render(
    <TemplateContext value={{ ...PLAIN, ai: true }}>
      <CreditsPage />
    </TemplateContext>,
  );

it('explica de otra forma, avisa que puede equivocarse y al volver no gasta otra', async () => {
  help();
  await userEvent.click(await screen.findByRole('button', { name: 'Explícamelo de otra forma' }));
  expect(await screen.findByText('denominador')).toBeInTheDocument();
  expect(screen.getByText(/Lo escribió una IA y puede equivocarse/)).toBeInTheDocument();
  expect(sent.find((s) => s.at === 'POST /ai/tutor')?.body).toMatchObject({
    task: 'EXPLAIN',
    question: 'q1',
  });
  cleanup();
  help();
  expect(await screen.findByText('denominador')).toBeInTheDocument();
  expect(count('POST /ai/tutor')).toBe(1);
});

it('sin IA, o apagada para alumnos, no aparece nada', async () => {
  const { container } = help(false);
  expect(container).toBeEmptyDOMElement();
  expect(sent).toHaveLength(0);
  cleanup();
  replies['GET /ai/tutor'] = () => [200, { data: { open: false } }];
  const { container: off } = help();
  await waitFor(() => expect(count('GET /ai/tutor')).toBe(1));
  expect(off).toBeEmptyDOMElement();
});

it('con un examen abierto o sin ayudas lo dice, y no deja pedir', async () => {
  replies['GET /ai/tutor'] = () => [200, { data: { open: true, exam: true, left: 3, limit: 20 } }];
  help();
  expect(await screen.findByText(/Tienes un examen o simulacro abierto/)).toBeInTheDocument();
  expect(screen.queryByRole('button')).toBeNull();
  cleanup();
  replies['GET /ai/tutor'] = () => [200, { data: { open: true, exam: false, left: 0, limit: 20 } }];
  help();
  expect(
    await screen.findByText('Ya usaste tus 20 ayudas con IA de este mes.'),
  ).toBeInTheDocument();
  expect(screen.queryByRole('button')).toBeNull();
});

it('si falla, dice por qué y deja intentar otra vez', async () => {
  replies['GET /ai/tutor/jobs/j1'] = () => [
    200,
    { data: { id: 'j1', done: true, problem: 'No se pudo.', text: null } },
  ];
  help();
  await userEvent.click(await screen.findByRole('button'));
  expect(await screen.findByText('No se pudo.')).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Explícamelo de otra forma' })).toBeEnabled();
});

it('la página reúne lo que hace la IA, y la ayuda a alumnos se enciende con su máximo', async () => {
  page();
  expect(await screen.findByRole('link', { name: /Crear un curso/ })).toHaveAttribute(
    'href',
    expect.stringContaining('/cursos/crear-con-ia'),
  );
  expect(screen.getByRole('link', { name: /Leer un examen/ })).toBeInTheDocument();
  const turn = screen.getByRole('switch', { name: 'Ayuda con IA para tus alumnos' });
  expect(turn).toHaveAttribute('aria-checked', 'false');
  replies['PUT /ai/credits/settings'] = () => [
    200,
    { data: { ...credits, helps: { ...credits.helps, on: true } } },
  ];
  await userEvent.click(turn);
  await waitFor(() => expect(turn).toHaveAttribute('aria-checked', 'true'));
  expect(sent.at(-1)?.body).toEqual({
    low_balance: 20,
    teacher_limit: 0,
    student_on: true,
    student_limit: 20,
  });
});

it('con la cuenta de la institución no habla de saldo ni de comprar', async () => {
  replies['GET /ai/credits'] = () => [200, { data: { ...credits, own: true, balance: 0 } }];
  page();
  expect(await screen.findByText('Con la cuenta de tu institución')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Comprar créditos' })).toBeNull();
  expect(screen.queryByText('Créditos disponibles')).toBeNull();
});

it('la llave se escribe sin verse, se manda una vez y después solo queda su final', async () => {
  replies['GET /institution/ai-key'] = () => [
    200,
    {
      data: null,
      open: false,
      default: 'anthropic',
      providers: [{ id: 'anthropic', name: 'Anthropic', begins: 'sk-ant-', pdf: true }],
    },
  ];
  replies['PUT /institution/ai-key'] = () => [
    422,
    { message: 'x', errors: { secret_key: ['El proveedor no reconoce esta llave.'] } },
  ];
  const onOpen = vi.fn();
  render(<OwnKey onOpen={onOpen} />);
  const field = await screen.findByLabelText('Llave de la cuenta');
  expect(field).toHaveAttribute('type', 'password');
  await userEvent.type(field, 'sk-ant-inventada');
  await userEvent.click(screen.getByRole('button', { name: 'Probar y guardar' }));
  expect(await screen.findByText('El proveedor no reconoce esta llave.')).toBeInTheDocument();
  expect(onOpen).not.toHaveBeenCalled();
  replies['PUT /institution/ai-key'] = () => [
    200,
    {
      data: {
        provider: 'anthropic',
        secret_last: 'WXYZ',
        connected_at: '2026-12-30T10:00:00Z',
      },
      open: true,
      default: 'anthropic',
      providers: [{ id: 'anthropic', name: 'Anthropic', begins: 'sk-ant-', pdf: true }],
    },
  ];
  await userEvent.click(screen.getByRole('button', { name: 'Probar y guardar' }));
  expect(
    await screen.findByText('Conectada con Anthropic. La llave termina en WXYZ.'),
  ).toBeInTheDocument();
  expect(sent.at(-1)?.body).toEqual({
    provider: 'anthropic',
    secret_key: 'sk-ant-inventada',
    teacher_limit: 300,
  });
  expect(document.body.innerHTML).not.toContain('sk-ant-inventada');
  expect(onOpen).toHaveBeenCalledWith({ ai: true });
});
