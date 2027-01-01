import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { CourseOffer, ModuleInput } from '../../sales/api';
import { Office } from '../../permissions';
import { PLAIN, TemplateContext } from '../../template';
import type { LearnCourse } from '../api';
import { SaveButton } from '../../ui/SaveButton';
import { SavePageContext, useSavePage } from '../../ui/saving';
import { StepNav } from '../StepNav';
import { placeOf } from '../steps';
import { Sale } from './Sale';

/** La pantalla que contiene a «Venta y pagos», con su botón. */
function Saving({ children }: { children: ReactNode }) {
  const page = useSavePage('prueba');
  return (
    <SavePageContext value={page}>
      <SaveButton page={page} />
      {children}
    </SavePageContext>
  );
}
const save = () => userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

let sent: Partial<ModuleInput>[];
const modules = [
  { id: 's1', title: 'Módulo 1', part: 1, free: false },
  { id: 's2', title: 'Módulo 2', part: 2, free: false },
];
const start = {
  ...{ id: 'c1', title: 'Verano', price: '400', parts: 3, listed: true, free: 0, sections: 2 },
  ...{ trying: 0, sells_to: 'ALL', mode: 'MODULES', may_modules: true, suggested: 2 },
  modules: {
    ...{ initial: '100.00', parts: ['150.00', '150.00'], first_part: 'NEXT_MONTH' },
    ...{ first_part_on: null, due_day: 5, every: 1, every_unit: 'MONTH', may_advance: true },
    ...{ full_discount: 0, in_order: false, opens_unpaid: false, paid_certificate: false },
    ...{ initial_opens_first: true, auto: false, total: '400.00', full: '400.00', modules },
    calendar: [
      { part: 0, due_on: '2027-01-04', amount: '100.00', opens: [] },
      { part: 1, due_on: '2027-02-05', amount: '150.00', opens: ['Módulo 1'] },
      { part: 2, due_on: '2027-03-05', amount: '150.00', opens: ['Módulo 2'] },
    ],
  },
} as unknown as CourseOffer;

beforeEach(() => {
  sent = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? 'null')) as { preview?: boolean } | null;
      if (init?.method === 'PUT' && !body?.preview) sent.push(body as Partial<ModuleInput>);
      return Promise.resolve(
        new Response(JSON.stringify({ data: start }), {
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    }),
  );
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function Selling() {
  const [now, setNow] = useState(start);
  return (
    <Saving>
      <Sale free={false} onFree={vi.fn()} offer={now} onChange={setNow} />
    </Saving>
  );
}
const last = async (more: object) => {
  await save();
  await waitFor(() => expect(sent.at(-1)).toMatchObject(more), { timeout: 4000 });
};

it('las cuotas vencen por semanas: el día fijo del mes desaparece', async () => {
  render(<Selling />);
  expect(screen.getByRole('columnheader', { name: 'Plazo máximo' })).toBeInTheDocument();
  expect(screen.getByLabelText('Día del mes')).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Vence'), 'WEEK');
  expect(screen.queryByLabelText('Día del mes')).toBeNull();
  await last({ every: 1, every_unit: 'WEEK', due_day: null });
  await userEvent.clear(screen.getByLabelText('Cada cuántas semanas'));
  await userEvent.type(screen.getByLabelText('Cada cuántas semanas'), '2');
  await last({ every: 2, every_unit: 'WEEK' });
  expect(screen.getByRole('option', { name: '2 semanas después' })).toBeInTheDocument();
}, 15000);

it('un módulo de muestra se abre sin pago, y el curso puede llevar su propio ritmo', async () => {
  render(<Selling />);
  await userEvent.selectOptions(screen.getByLabelText('«Módulo 1» se abre con'), 'free');
  await last({ samples: ['s1'], opens: { s1: 0, s2: 2 } });
  await userEvent.click(
    screen.getByRole('checkbox', { name: 'El alumno puede adelantar cuotas y avanzar' }),
  );
  await last({ may_advance: false, samples: ['s1'] });
}, 15000);

it('al terminar un módulo se ofrece pagar el que sigue, salvo que ya esté pagado', () => {
  const course = (paid: boolean) => {
    const lock = {
      reason: 'MODULE',
      at: '2090-02-05',
      company: false,
      part: 2,
      paid,
      amount: '200.00',
    };
    const item = (id: string, done: boolean, own: unknown = null) => ({
      ...{ id, type: 'LINK', title: `Lectura ${id}`, required: true, completion: 'VIEW' },
      ...{ done, lock: own, text: null },
    });
    return {
      ...{ id: 'c1', title: 'Verano', summary: null, level: null, progress: 50 },
      sections: [
        { id: 'a', title: 'Módulo 1', items: [item('i1', true)] },
        { id: 'b', title: 'Módulo 2', items: [item('i2', false, lock)], module: lock },
      ],
    } as unknown as LearnCourse;
  };
  const show = (shown: LearnCourse) => {
    const place = placeOf(shown, 'i1');
    if (place === null) throw new Error('falta el elemento');
    return render(
      <Office value={false}>
        <TemplateContext value={{ ...PLAIN, off: [] }}>
          <StepNav course={shown} place={place} done onDone={null} busy={false} />
        </TemplateContext>
      </Office>,
    );
  };
  const { unmount } = show(course(false));
  expect(screen.getByText('Terminaste «Módulo 1»')).toBeVisible();
  expect(
    screen.getByText(
      /Cuota 2 · S\/\s200\.00\. Se abre apenas la pagues\. Tienes plazo hasta el 5 de febrero/,
    ),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: /^Pagar S\/\s200\.00 y seguir$/ })).toBeVisible();
  unmount();
  show(course(true));
  expect(screen.getByText(/Ya la pagaste\. Se abre el 5 de febrero/)).toBeVisible();
  expect(screen.queryByRole('button', { name: /y seguir$/ })).toBeNull();
});
