import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { PlanPage } from '../billing/PlanPage';
import { screensOf } from '../institution/menus';
import { Office } from '../permissions';
import type { Bank } from '../questions/api';
import { PLAIN, TemplateContext } from '../template';
import { type Credits } from './api';
import { CreditsPage } from './CreditsPage';
import { WriteMaterial } from './WriteMaterial';
import { WriteQuestions } from './WriteQuestions';

const bank: Bank = {
  id: 'b1',
  course_id: null,
  topics: [
    {
      id: 't1',
      unit: 'Números',
      title: 'Fracciones',
      concept: '',
      questions: 2,
      before: [],
      can_change: true,
    },
  ],
};
const credits: Credits = {
  open: true,
  balance: 10,
  lots: [{ source: 'GIFT', remaining: 10, expires_at: '2099-01-01T05:00:00Z' }],
  tariff: { QUESTION: 1, SHORT: 2, MEDIUM: 3, LONG: 5, OUTLINE: 1 },
  used: 3,
  monthly: null,
  low_balance: 20,
  teacher_limit: 0,
  asked: false,
  movements: [],
};
const written = (number: number, doubt: string | null) => ({
  number,
  line: null,
  name: 'x',
  kind: 'single',
  topic: '',
  notes: [],
  before: '',
  kept: [],
  images: 0,
  traits: [],
  print: String(number),
  shown: { stem: `Pregunta ${String(number)}`, lines: [], explanation: '' },
  preview: null,
  doubt,
});

type Reply = [status: number, body: unknown];
let replies: Record<string, (body: Record<string, unknown>) => Reply>;
const sent: { at: string; body: Record<string, unknown> }[] = [];

beforeEach(() => {
  sessionStorage.clear();
  sent.length = 0;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  replies = { 'GET /ai/credits': () => [200, { data: credits }] };
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, options: RequestInit) => {
      const at = `${options.method ?? 'GET'} ${url.replace(/^.*\/api\/v1/, '')}`;
      const body = (typeof options.body === 'string' ? JSON.parse(options.body) : {}) as Record<
        string,
        unknown
      >;
      sent.push({ at, body });
      const [status, data] = replies[at]?.(body) ?? [404, {}];
      return Promise.resolve(new Response(JSON.stringify(data), { status }));
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const open = (onSaved = vi.fn()) => {
  render(<WriteQuestions bank={bank} onSaved={onSaved} onClose={vi.fn()} />);
  return onSaved;
};

it('dice cuánto cuesta y cuánto queda antes de pedir, y cambia con la cantidad', async () => {
  open();
  expect(await screen.findByText('Cuesta 4 créditos. Después quedarán 6.')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Cantidad'), { target: { value: '8' } });
  expect(screen.getByText('Cuesta 8 créditos. Después quedarán 2.')).toBeTruthy();
  expect(screen.queryByLabelText('Escribe la categoría')).toBeNull();
  fireEvent.change(screen.getByLabelText('Categoría'), { target: { value: '' } });
  expect(screen.getByLabelText('Escribe la categoría')).toBeTruthy();
});

it('las matemáticas esperan cerradas, y se piden como las demás', async () => {
  replies['POST /ai/questions'] = () => [201, { data: { id: 'j1' } }];
  open();
  const math = (await screen.findByText(/^Matemáticas:/)).closest('details');
  expect(math).not.toHaveAttribute('open');
  fireEvent.click(screen.getByText(/^Matemáticas:/));
  expect(screen.getByText(/quedan en borrador para que las revises/)).toBeTruthy();
  fireEvent.click(screen.getByLabelText('Intervalo'));
  fireEvent.click(screen.getByRole('button', { name: 'Crear preguntas' }));
  await vi.waitFor(() =>
    expect(sent.find((s) => s.at === 'POST /ai/questions')?.body.kinds).toContain('interval'),
  );
});

it('muestra lo escrito con lo dudoso sin marcar, y guarda solo lo marcado', async () => {
  const saved = [{ id: 'q1', kind: 'single', stem: 'Pregunta 1' }];
  replies['POST /ai/questions'] = () => [201, { data: { id: 'j1' } }];
  replies['GET /ai/jobs/j1'] = () => [
    200,
    {
      data: {
        id: 'j1',
        done: true,
        charged: 2,
        problem: null,
        questions: [written(1, null), written(2, 'Falta un dato.')],
        discarded: [{ number: 3, name: 'Otra', message: 'Ya está en el banco.' }],
        checked: true,
      },
    },
  ];
  replies['POST /ai/jobs/j1/questions'] = () => [200, { data: { questions: saved } }];
  const onSaved = open();
  fireEvent.click(await screen.findByRole('button', { name: 'Crear preguntas' }));
  expect(await screen.findByText(/Se cobró 2 créditos/)).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>('Usar esta pregunta 1').checked).toBe(true);
  expect(screen.getByLabelText<HTMLInputElement>('Usar esta pregunta 2').checked).toBe(false);
  expect(screen.getByText('Falta un dato.')).toBeTruthy();
  expect(screen.getByText('Descartada, no se cobró.')).toBeTruthy();
  // Cerrar y volver encuentra el mismo pedido
  expect(sessionStorage.getItem('ai-questions:b1')).toBe('j1');
  fireEvent.click(screen.getByRole('button', { name: 'Usar las marcadas' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
  expect(sent.at(-1)?.body).toEqual({ numbers: [1] });
  expect(sessionStorage.getItem('ai-questions:b1')).toBeNull();
});

it('si falla, lo dice y deja el pedido como estaba', async () => {
  replies['POST /ai/questions'] = () => [201, { data: { id: 'j1' } }];
  replies['GET /ai/jobs/j1'] = () => [
    200,
    {
      data: {
        id: 'j1',
        done: true,
        charged: 0,
        problem: 'La IA no respondió bien. No se gastaron créditos. Intenta otra vez.',
        questions: [],
        discarded: [],
        checked: true,
      },
    },
  ];
  open();
  fireEvent.change(await screen.findByLabelText(/Material de apoyo/), {
    target: { value: 'Mi texto' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Crear preguntas' }));
  expect(await screen.findByText(/No se gastaron créditos/)).toBeTruthy();
  expect((await screen.findByLabelText<HTMLTextAreaElement>(/Material de apoyo/)).value).toBe(
    'Mi texto',
  );
});

it('sin saldo, el docente le pide a su administración, sin ver precios', async () => {
  replies['POST /ai/questions'] = () => [
    402,
    {
      code: 'AI_CREDITS_REQUIRED',
      message: 'Esto cuesta 4 créditos y quedan 2.',
      need: 4,
      have: 2,
    },
  ];
  replies['POST /ai/credits/requests'] = () => [202, null];
  const { container } = render(
    <Office value={false}>
      <TemplateContext value={{ ...PLAIN, ai: true }}>
        <WriteQuestions bank={bank} onSaved={vi.fn()} onClose={vi.fn()} />
      </TemplateContext>
    </Office>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Crear preguntas' }));
  const box = await screen.findByRole('alert');
  expect(within(box).getByText('No alcanzan los créditos')).toBeTruthy();
  expect(container.textContent).not.toMatch(/S\//);
  expect(within(box).queryByText('Comprar créditos')).toBeNull();
  fireEvent.click(within(box).getByRole('button', { name: 'Pedir a la administración' }));
  expect(await screen.findByText(/recibió tu pedido/)).toBeTruthy();
  expect(sent.at(-1)?.body).toEqual({ needed: 4 });
});

it('la página dice lo que queda, de dónde vino y hasta cuándo', async () => {
  render(<CreditsPage />);
  expect(await screen.findByText(/10 de regalo, hasta el/)).toBeTruthy();
  expect(screen.getByText('Una pregunta comprobada')).toBeTruthy();
  expect(screen.queryByText('Control')).toBeNull();
});

it('sin la llave del proveedor no aparece en el menú', () => {
  const who = { role: 'TEACHER', permissions: null } as const;
  const has = (ai: boolean) =>
    screensOf(who, { ...PLAIN, ai }).some((item) => item.path === '/creditos-ia');
  expect(has(false)).toBe(false);
  expect(has(true)).toBe(true);
});

it('se compra en la página del plan, y avisa que falta confirmar el pago', async () => {
  const pack = { id: 'p1', credits: 100, price: 29, valid_months: 12 };
  const shop = { packs: [pack], question: 1, balance: 0, purchases: [] };
  replies['GET /institution/plan'] = () => [200, { data: null }];
  replies['GET /institution/credits'] = () => [200, { data: shop }];
  replies['POST /institution/credits'] = () => [
    201,
    {
      data: {
        ...shop,
        purchases: [
          {
            id: 'c1',
            credits: 100,
            amount: 29,
            status: 'PENDING',
            created_at: '2026-12-26T10:00:00Z',
            paid_at: null,
            note: null,
          },
        ],
      },
    },
  ];
  render(<PlanPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Comprar 100 créditos' }));
  expect(screen.getByText('Vas a pedir 100 créditos por S/ 29.')).toBeTruthy();
  fireEvent.click(screen.getByText('Hacer el pedido'));
  expect(await screen.findByText(/Se suman apenas NexoSkill confirme tu pago/)).toBeTruthy();
  expect(sent.at(-1)?.body).toEqual({ pack_id: 'p1' });
});

it('el material se retoma aunque se cierre la ventana, y solo entra al curso al agregarlo', async () => {
  let done = false;
  replies['POST /ai/materials'] = () => [201, { data: { id: 'j9' } }];
  replies['GET /ai/jobs/j9'] = () => [
    200,
    {
      data: {
        id: 'j9',
        done,
        charged: 2,
        problem: null,
        questions: [],
        discarded: [],
        checked: true,
        material: done ? { title: 'Sesión', text: 'Inicio.' } : null,
      },
    },
  ];
  const onAdd = vi.fn(() => Promise.resolve());
  const view = () => <WriteMaterial courseId="c1" level="SCHOOL" onAdd={onAdd} onClose={vi.fn()} />;
  const first = render(view());
  fireEvent.click(await screen.findByRole('button', { name: /^Sesión de clase/ }));
  fireEvent.change(screen.getByLabelText('Tema'), { target: { value: 'El agua' } });
  fireEvent.click(screen.getByRole('button', { name: 'Crear borrador' }));
  await waitFor(() => expect(sent.some((s) => s.at === 'GET /ai/jobs/j9')).toBe(true));
  first.unmount();
  done = true;
  render(view());
  fireEvent.click(await screen.findByRole('button', { name: 'Ya lo revisé, agregar al curso' }));
  await waitFor(() =>
    expect(onAdd).toHaveBeenCalledWith({ title: 'Sesión', text: 'Inicio.' }, 'PLAN'),
  );
  await waitFor(() => expect(sessionStorage.length).toBe(0));
});
