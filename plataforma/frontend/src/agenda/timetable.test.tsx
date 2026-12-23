import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Campuses } from './Campuses';
import { lanes, weekdayOf } from './lanes';
import type { Block, Campus } from './schedule';
import { MyTimetable, Timetables, TodayBlocks } from './Timetable';

const block = (id: string, weekday: number, starts: string, ends: string): Block => ({
  id,
  weekday,
  starts,
  ends,
  name: `Clase ${id}`,
  title: null,
  course_id: 'c',
  course: `Clase ${id}`,
  teacher: 'Marta Quispe',
  campus_id: null,
  campus: null,
  room: 'Aula 3',
});
const campus: Campus = {
  id: 's',
  name: 'Sede norte',
  address: null,
  capacity: 60,
  open: false,
  blocks: 2,
  manager: null,
};
let routes: Record<string, () => unknown>;
let sent: { key: string; body: unknown }[];

beforeEach(() => {
  sent = [];
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  routes = {
    'GET /schedule': () => [block('a', 1, '08:00', '09:30')],
    'GET /schedule/courses': () => [{ id: 'c', title: 'Álgebra' }],
    'GET /campuses': () => [campus, { ...campus, id: 'n', name: 'Sede sur', open: true }],
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '')}`;
    if (typeof init.body === 'string') sent.push({ key, body: JSON.parse(init.body) });
    const answer = routes[key]?.();
    if (answer instanceof Response) return Promise.resolve(answer);
    return Promise.resolve(
      new Response(JSON.stringify({ data: answer }), { status: answer === undefined ? 500 : 200 }),
    );
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('los bloques que se cruzan van lado a lado, y los demás usan todo el ancho', () => {
  const day = [
    block('a', 1, '08:00', '10:00'),
    block('b', 1, '09:00', '11:00'),
    block('c', 1, '10:00', '11:00'),
    block('d', 1, '11:00', '12:00'),
  ];
  expect(lanes(day).map((p) => [p.block.id, p.lane, p.lanes])).toEqual([
    ['a', 0, 2],
    ['b', 1, 2],
    ['c', 0, 2],
    ['d', 0, 1],
  ]);
  expect(weekdayOf(new Date(2026, 11, 27))).toBe(7);
});

it('el docente agrega un bloque: empieza donde termina el anterior y se ve el cruce en su campo', async () => {
  routes['POST /schedule'] = () =>
    new Response(
      JSON.stringify({ message: 'x', errors: { starts: ['Se cruza con «Clase a».'] } }),
      {
        status: 422,
      },
    );
  render(<MyTimetable role="TEACHER" />);
  expect(await screen.findByText('1 hora y 30 minutos por semana')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Agregar el lunes' }));
  expect(await screen.findByLabelText('Empieza')).toHaveValue('09:30');
  // Una sede cerrada no se ofrece
  const places = screen.getByLabelText('Sede');
  expect(within(places).queryByText('Sede norte')).not.toBeInTheDocument();
  await userEvent.selectOptions(places, 'Sede sur');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByText('Se cruza con «Clase a».')).toBeInTheDocument();
  expect(sent[0]?.body).toEqual({
    course_id: 'c',
    title: null,
    weekday: 1,
    starts: '09:30',
    ends: '11:00',
    campus_id: 'n',
    room: null,
    teacher_id: null,
  });
});

it('el alumno mira su horario sin poder cambiarlo', async () => {
  render(<MyTimetable role="STUDENT" />);
  expect(await screen.findByText('Clase a')).toBeInTheDocument();
  expect(screen.getByText('Marta Quispe')).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

it('el administrador elige de quién es el horario', async () => {
  routes['GET /schedule/teachers'] = () => [
    { id: 'm', name: 'Marta', minutes: 90 },
    { id: 'j', name: 'Jorge', minutes: 0 },
  ];
  routes['GET /schedule?teacher=m'] = () => [block('a', 1, '08:00', '09:30')];
  routes['GET /schedule?teacher=j'] = () => [];
  render(<Timetables />);
  expect(await screen.findByText('Clase a')).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Docente'), 'Jorge');
  expect(await screen.findByText('Sin horas todavía')).toBeInTheDocument();
  expect(screen.queryByText('Clase a')).not.toBeInTheDocument();
});

it('en el inicio solo sale lo de hoy', async () => {
  const today = weekdayOf(new Date());
  routes['GET /family/l/schedule'] = () => [
    block('hoy', today, '08:00', '09:00'),
    block('otro', (today % 7) + 1, '08:00', '09:00'),
  ];
  render(<TodayBlocks student="l" />);
  expect(await screen.findByText('Clase hoy')).toBeInTheDocument();
  expect(screen.queryByText('Clase otro')).not.toBeInTheDocument();
});

it('antes de quitar una sede dice en cuántos horarios está', async () => {
  routes['GET /schedule/teachers'] = () => [];
  routes['DELETE /campuses/s'] = () => [];
  render(<Campuses />);
  expect(await screen.findByText('Cerrada')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Quitar Sede norte' }));
  expect(screen.getByText(/Está en 2 bloques de horario/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Quitar' }));
  expect(await screen.findByText(/Todavía no hay sedes/)).toBeInTheDocument();
});
