import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Entry } from './api';
import { Calendar } from './Calendar';
import { dayKey, weekOf } from './days';

const now = new Date();
const on = (day: number) => new Date(now.getFullYear(), now.getMonth(), day, 10).toISOString();
const entry = (over: Partial<Entry>): Entry => ({
  id: 'DUE:i1',
  kind: 'DUE',
  group: 'DUE',
  type: 'TASK',
  at: on(15),
  all_day: false,
  title: 'Ensayo',
  course: { id: 'c1', title: 'Historia' },
  minutes: null,
  path: '/cursos/c1/i1',
  url: null,
  done: false,
  cancelled: false,
  draft: false,
  movable: true,
  tells: true,
  note: null,
  event: null,
  ...over,
});
let list: Entry[];
let link: string | null;
let sent: { key: string; body: unknown }[];

beforeEach(() => {
  history.replaceState(null, '', '/calendario');
  sent = [];
  link = null;
  list = [entry({})];
  window.scrollTo = vi.fn();
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').replace(/\?.*/, '')}`;
    if (init.method !== 'GET')
      sent.push({
        key,
        body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : null,
      });
    if (key === 'POST /calendar/link') link = 'https://a.test/secreto.ics';
    const data: Record<string, unknown> = {
      'GET /calendar': list,
      'GET /calendar/link': { url: link },
      'POST /calendar/link': { url: link },
      'POST /calendar/items': { id: 'n1' },
      'GET /calendar/places': [
        { id: 'c1', title: 'Historia', mode: 'GUIDED', sections: [{ id: 's1', title: 'Uno' }] },
        { id: 'c2', title: 'Simulacros', mode: 'MOCKS', sections: [] },
      ],
    };
    return Promise.resolve(
      new Response(JSON.stringify({ data: data[key] ?? null }), {
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  });
});
afterEach(cleanup);

const cell = (day: number) =>
  screen.getByRole('button', { name: new RegExp(`^${String(day)} de `) }).parentElement as Element;

it('arrastrar lo publicado pregunta antes; un borrador se mueve sin preguntar', async () => {
  list = [entry({}), entry({ id: 'DUE:i2', title: 'Mapa', draft: true, tells: false })];
  render(<Calendar role="TEACHER" />);
  const data = { effectAllowed: '', setData: vi.fn() };
  const drag = async (name: RegExp, day: number) => {
    fireEvent.dragStart(await screen.findByRole('button', { name }), { dataTransfer: data });
    fireEvent.dragOver(cell(day), { dataTransfer: data });
    fireEvent.drop(cell(day), { dataTransfer: data });
  };
  await drag(/^Se entrega: Ensayo/, 20);
  expect(sent).toEqual([]);
  expect(screen.getByRole('dialog')).toHaveTextContent(/Antes: .*Ahora: .*les llega un aviso/);
  await userEvent.click(screen.getByRole('button', { name: 'Cambiar y avisar' }));
  expect(sent).toEqual([
    {
      key: 'POST /calendar/move',
      body: { entry: 'DUE:i1', at: on(20), course_id: 'c1', mock: false },
    },
  ]);
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await drag(/^Se entrega: Mapa/, 21);
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('se crea un cuestionario en el día tocado y se pasa a completarlo', async () => {
  render(<Calendar role="TEACHER" />);
  await screen.findByRole('button', { name: /^Se entrega: Ensayo/ });
  await userEvent.click(cell(18));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.click(dialog.getByRole('radio', { name: 'Cuestionario' }));
  // Un curso de solo simulacros no recibe cuestionarios
  expect(await dialog.findByRole('option', { name: 'Historia' })).toBeInTheDocument();
  expect(dialog.queryByRole('option', { name: 'Simulacros' })).not.toBeInTheDocument();
  await userEvent.type(dialog.getByLabelText('Título'), 'Repaso');
  await userEvent.click(dialog.getByRole('button', { name: 'Crear y completar' }));
  await waitFor(() => expect(location.pathname).toBe('/cursos/c1'));
  expect(sent[0]).toMatchObject({
    key: 'POST /calendar/items',
    body: { type: 'QUIZ', title: 'Repaso', course_id: 'c1', section_id: 's1', times: 1 },
  });
  expect(dayKey(new Date((sent[0]?.body as { opens_at: string }).opens_at))).toBe(
    dayKey(new Date(on(18))),
  );
});

it('las casillas y el curso filtran, y la semana va de lunes a domingo', async () => {
  list = [
    entry({}),
    entry({
      id: 'x',
      kind: 'CLASS',
      group: 'CLASS',
      title: 'Clase 1',
      course: { id: 'c3', title: 'Arte' },
    }),
  ];
  render(<Calendar role="STUDENT" />);
  expect(await screen.findByRole('button', { name: /^\d.*Clase 1/ })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('checkbox', { name: 'Clases' }));
  expect(screen.queryByRole('button', { name: /^\d.*Clase 1/ })).not.toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Curso'), 'Arte');
  expect(screen.queryByRole('button', { name: /^Se entrega: Ensayo/ })).not.toBeInTheDocument();
  const week = weekOf(new Date(2026, 11, 27));
  expect([week[0]?.getDate(), week[6]?.getDate(), week.length]).toEqual([21, 27, 7]);
});

it('una serie se quita entera o solo ese día', async () => {
  list = [
    entry({
      id: 'e1',
      kind: 'EVENT',
      group: 'EVENT',
      type: null,
      title: 'Reunión',
      course: null,
      path: null,
      note: 'Traer **actas**',
      event: { id: 'e1', audience: 'PERSONAL', editable: true, series: true },
    }),
  ];
  render(<Calendar role="TEACHER" />);
  await userEvent.click(await screen.findByRole('button', { name: /^\d.*Reunión/ }));
  expect(screen.getByText('actas').tagName).toBe('STRONG');
  await userEvent.click(screen.getByRole('button', { name: 'Quitar' }));
  await userEvent.click(screen.getByRole('button', { name: 'Quitar este y los que siguen' }));
  expect(sent.map((s) => s.key)).toEqual(['DELETE /calendar/events/e1']);
});

it('el enlace secreto se crea cuando se pide, y cambiarlo avisa antes', async () => {
  render(<Calendar role="STUDENT" />);
  await userEvent.click(screen.getByRole('button', { name: 'Conectar calendario' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Crear mi enlace' }));
  expect(await screen.findByLabelText('Tu enlace secreto')).toHaveValue(
    'https://a.test/secreto.ics',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Cambiar enlace' }));
  expect(screen.getByText(/deja de funcionar/)).toBeInTheDocument();
  expect(sent).toHaveLength(1);
});
