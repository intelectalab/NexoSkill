import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Draft, PayKeys } from '../courses/api';
import { SectionConditions } from '../courses/form/SectionConditions';
import { InstitutionPage } from '../institution/InstitutionPage';
import { PLAIN } from '../template';
import { texts } from './moduleTexts';
import { PlanTable } from './PlanTable';

let routes: Record<string, unknown>;
let sent: { key: string; body: unknown }[];
const body = (key: string) => sent.filter((s) => s.key === key).at(-1)?.body;

beforeEach(() => {
  sent = [];
  routes = { 'GET /notices': { data: { unread: 0, items: [] } } };
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').split('?')[0] ?? ''}`;
    sent.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : null });
    const answer = routes[key];
    if (answer === undefined) return Promise.reject(new Error(`Sin respuesta: ${key}`));
    return Promise.resolve(
      new Response(JSON.stringify(typeof answer === 'function' ? answer() : answer)),
    );
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const parts = (dated: boolean, after: boolean) =>
  ['100.00', '150.00', '150.00'].map((amount, part) => ({
    part,
    amount,
    due_on: dated ? `2090-0${String(part + 1)}-31` : null,
    opens: [`Módulo ${String(part + 1)}`],
    after: after && part > 0 ? `Módulo ${String(part)}` : null,
  }));

it('la tabla del comprador dice que se abre al pagar, y la fecha va al final como plazo', () => {
  render(<PlanTable parts={parts(true, false)} total="400.00" by="DATE" />);
  expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual([
    'Pago',
    'Monto',
    'Abre',
    'Plazo máximo',
  ]);
  expect(screen.getByText(/La fecha es el plazo máximo para pagarlo, no el día/)).toBeVisible();
  expect(screen.queryByText(/Se habilita/)).toBeNull();
});

it('por avance no queda ni una fecha; con lo que ocurra primero, las dos condiciones juntas', () => {
  const { unmount } = render(<PlanTable parts={parts(false, true)} total={null} by="DONE" />);
  expect(screen.getAllByRole('columnheader')).toHaveLength(3);
  expect(document.body).not.toHaveTextContent(/2090|plazo/i);
  expect(screen.getByRole('row', { name: /^Cuota 1/ })).toHaveTextContent(
    'Se habilita al terminar «Módulo 1»',
  );
  unmount();
  render(<PlanTable parts={parts(true, true)} total={null} by="FIRST" />);
  expect(screen.getByRole('row', { name: /^Cuota 2/ })).toHaveTextContent(
    /Se habilita al terminar «Módulo 2», o el 31 .*: lo que ocurra primero/,
  );
});

it('las palabras del módulo por pagar', () => {
  const { detail, company, title } = texts.learn;
  const wait = { at: '2090-02-04', part: 2, amount: '150.00' };
  expect(title(wait)).toMatch(/^Cuota 2 · S\/\s150\.00$/);
  expect(detail({ at: null })).toBe('Se abre al completar tus pagos');
  expect(detail({ ...wait, at: null })).toBe('Se abre apenas la pagues.');
  expect(detail({ ...wait, at: '2020-02-04' })).toMatch(/El plazo venció el 4 de febrero/);
  const needs = { item: 'Módulo 1', on: '2090-02-04', any: true };
  expect(detail({ ...wait, needs })).toMatch(
    /^Se abre al pagarla y terminar «Módulo 1», o desde el 4 de febrero/,
  );
  expect(detail({ ...wait, paid: true, needs })).toMatch(/lo que ocurra primero\.$/);
  expect(company({ at: '2090-02-04' })).toMatch(/^Lo paga tu empresa\. Se abre apenas pague\./);
});

const section = (id: string, title: string) => ({ id, title, items: [], conditions: null });
const keys = (paid = 0): PayKeys => ({
  parts: 2,
  modules: {
    s1: { part: 0, free: false, paid },
    s2: { part: 1, free: false, paid },
    s3: { part: 2, free: false, paid },
  },
});
const draft = (more: PayKeys | null) =>
  ({
    id: 'c1',
    sections: [section('s1', 'Módulo 1'), section('s2', 'Módulo 2'), section('s3', 'Módulo 3')],
    groups: [],
    keys: more,
  }) as unknown as Draft;
const openKey = (course: Draft, onSaved = vi.fn()) => {
  const [, second] = course.sections;
  if (!second) throw new Error('falta el módulo');
  render(
    <SectionConditions course={course} section={second} onSaved={onSaved} onClose={vi.fn()} />,
  );
  return onSaved;
};

it('la llave de un módulo muestra «Estar pagado», avisa y se cambia ahí mismo', async () => {
  routes['PUT /sections/s2/payment'] = { data: draft(keys()) };
  const saved = openKey(draft(keys(3)));
  const pick = screen.getByLabelText('Qué pago lo abre');
  expect(screen.getByRole('group', { name: 'Estar pagado' })).toBeVisible();
  expect(pick).toHaveDisplayValue('Cuota 1');
  // Sin montos: solo se elige a qué cuota pertenece
  expect(screen.getByRole('dialog')).not.toHaveTextContent('S/');
  await userEvent.selectOptions(pick, 'Sin costo');
  expect(screen.getByText(/La cuota 1 no abriría ningún módulo/)).toBeVisible();
  expect(
    screen.getByText(/3 personas ya pagaron este módulo.*los pagos ya hechos no se devuelven/),
  ).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => expect(saved).toHaveBeenCalled());
  expect(body('PUT /sections/s2/payment')).toEqual({ part: 0, free: true });
  expect(body('PUT /sections/s2/conditions')).toBeUndefined();
});

it('en un curso que no se cobra por módulos la llave no menciona el pago', () => {
  openKey(draft(null));
  expect(screen.getByRole('dialog')).not.toHaveTextContent(/pag[ao]/i);
});

const learn = (open: boolean, more: object = {}) => {
  const lock = {
    ...{ reason: 'MODULE', at: '2090-01-31', company: false, part: 3, paid: false },
    ...{ amount: '100.00', order: 'o4', online: true, review: false, needs: null, also: null },
    ...more,
  };
  const item = {
    ...{ id: 'i1', type: 'LINK', title: 'Lectura', required: true, completion: 'VIEW' },
    ...{ done: false, lock: open ? null : lock, text: null },
  };
  return {
    data: {
      ...{ id: 'c1', title: 'Verano', summary: null, level: null, progress: 0, by_modules: true },
      sections: [
        { id: 's3', title: 'Módulo 3', items: [item], module: open ? { reason: 'OPEN' } : lock },
      ],
    },
  };
};
const enter = (path: string) => {
  history.replaceState(null, '', path);
  routes['GET /institution'] = {
    data: {
      ...{ name: 'Uno', brand_color: '#0b6f5a', level: 'HIGHER', logo: null },
      template: { ...PLAIN, off: [] },
    },
  };
  routes['GET /session'] = {
    data: {
      ...{ id: 'yo', first_name: 'Ana', last_name: 'D', email: null },
      ...{ role: 'STUDENT', permissions: null },
    },
  };
  render(<InstitutionPage />);
};

it('el módulo por pagar lleva a pagar esa cuota, y se abre sin recargar cuando se confirma', async () => {
  routes['GET /learn/courses/c1'] = learn(false);
  enter('/cursos/c1');
  expect(await screen.findByText(/^Cuota 3 · S\/\s100\.00$/)).toBeVisible();
  expect(screen.getByRole('link', { name: /^Pagar S\/\s100\.00: Módulo 3$/ })).toHaveAttribute(
    'href',
    '/catalogo/pagar/o4',
  );
  routes['GET /learn/courses/c1'] = learn(true);
  act(() => void window.dispatchEvent(new Event('focus')));
  expect(await screen.findByText('Listo: ya se abrió «Módulo 3».')).toBeVisible();
  expect(screen.queryByRole('link', { name: /^Pagar/ })).toBeNull();
});

it('lo que paga la empresa, y lo que ya se avisó, no llevan botón', async () => {
  routes['GET /learn/courses/c1'] = learn(false, { company: true, amount: null, order: null });
  enter('/cursos/c1');
  expect(await screen.findByText(/^Lo paga tu empresa\. Se abre apenas pague/)).toBeVisible();
  expect(screen.queryByRole('link', { name: /^Pagar/ })).toBeNull();
  routes['GET /learn/courses/c1'] = learn(false, { review: true, order: null });
  act(() => void window.dispatchEvent(new Event('focus')));
  expect(await screen.findByText(/^Ya avisaste tu pago/)).toBeVisible();
  expect(screen.queryByRole('link', { name: /^Pagar/ })).toBeNull();
});

it('la dirección de una cuota abre solo su compra, lista para pagarla', async () => {
  const order = (part: number, plan: string) => ({
    ...{ id: `${plan}${String(part)}`, number: part, total: '100.00', status: 'PENDING' },
    ...{ method: null, reference: null, reason: null, at: '2027-01-12 15:00:00+00', paid_at: null },
    ...{ bundle: null, coupon: null, discount: '0.00', plan_id: plan, subscription_id: null },
    ...{ part, parts: 4, due_on: null, late: false, checking: false, online: false },
    ...{ kind: part === 1 ? 'INITIAL' : 'MODULE', opens: [], together: null },
    items: [{ course_id: 'c1', title: `Curso ${plan}`, price: '100.00' }],
  });
  routes['GET /purchases'] = {
    ...{ data: [order(2, 'a'), order(3, 'a'), order(1, 'b')], instructions: null, plan: null },
  };
  enter('/catalogo/compras/a3');
  const article = await screen.findByRole('article');
  expect(within(article).getAllByText('Cuota 2 de 3')[0]).toBeVisible();
  expect(within(article).getByRole('button', { name: 'Ya pagué' })).toBeVisible();
  await userEvent.click(screen.getByRole('link', { name: 'Ver todas mis compras' }));
  expect(await screen.findAllByRole('article')).toHaveLength(2);
});
