import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { CourseAttendance } from './api';
import { Attendance } from './Attendance';
import { MarkMine } from './MarkMine';
import { RoomScreen } from './RoomScreen';

const none = { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0, percent: null };
const plain = {
  date: '2027-03-10',
  start: '18:45',
  end: '20:30',
  late: '19:10',
  mode: 'ROOM',
  title: null,
  item_id: null,
};
const blank = { ...plain, classes: [] as object[] };
const session = {
  mode: 'ROOM',
  start: '18:45',
  end: '20:30',
  late: '19:10',
  state: 'OPEN',
} as const;
const row = (id: string, date: string, state: 'OPEN' | 'SOON' | 'ENDED', counts = none) => ({
  id,
  date,
  title: null,
  item_id: null,
  session: { ...session, state },
  day_fixed: counts !== none,
  counts,
});
let course: CourseAttendance;
let sent: { key: string; body: unknown }[];
let answers: Record<string, unknown>;
let refused: Record<string, string[]> | null;

beforeEach(() => {
  sent = [];
  refused = null;
  course = {
    sheets: [],
    students: [{ id: 'a', name: 'Ana', counts: none }],
    classes: [],
    excuses: [],
  };
  answers = {};
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '')}`;
    if (init.method !== 'GET') {
      sent.push({
        key,
        body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : null,
      });
      if (refused)
        return Promise.resolve(
          Response.json({ message: 'Revisa', errors: refused }, { status: 422 }),
        );
    }
    // La tabla por sesión y cómo va cada alumno se prueban en reports/attendance.test.tsx
    if (key.endsWith('/report/attendance'))
      return Promise.resolve(Response.json({ message: 'No' }, { status: 404 }));
    const data = answers[key] ?? (key.includes('/sessions/new') ? blank : course);
    return Promise.resolve(Response.json({ data }));
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('programar una sesión son dos toques: llega llena y dice qué va a pasar', async () => {
  const user = userEvent.setup();
  render(<Attendance courseId="c" />);
  await user.click(await screen.findByRole('button', { name: 'Programar una sesión' }));
  expect(await screen.findByLabelText('Día')).toHaveValue('2027-03-10');
  expect(screen.getByRole('radio', { name: /Con un código en el salón/ })).toBeChecked();
  expect(screen.getByText(/^Se puede marcar de 6:45/)).toHaveTextContent(
    /Desde las 7:10.* cuenta como tarde/,
  );
  // Lo demás está cerrado, y sin clases en vivo no se ofrece esa forma
  expect(screen.getByLabelText('Hasta')).not.toBeVisible();
  expect(screen.queryByRole('radio', { name: /clase en vivo/ })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  expect(sent).toEqual([
    { key: 'POST /courses/c/attendance/sessions', body: { ...plain, weeks: 1 } },
  ]);
  expect(await screen.findByRole('button', { name: 'Pasar lista' })).toBeVisible();
});

it('si algo está mal en «Más opciones», se abre y se ve', async () => {
  const user = userEvent.setup();
  refused = { late: ['Tiene que estar entre las dos.'] };
  render(<Attendance courseId="c" />);
  await user.click(await screen.findByRole('button', { name: 'Programar una sesión' }));
  await user.click(await screen.findByRole('button', { name: 'Guardar cambios' }));
  expect(await screen.findByText('Tiene que estar entre las dos.')).toBeVisible();
  expect(screen.getByLabelText('Es tarde desde')).toBeInvalid();
});

it('la clase en vivo pone su día y su hora', async () => {
  const user = userEvent.setup();
  const clase = {
    item_id: 'v',
    title: 'Repaso',
    date: '2027-03-12',
    start: '09:50',
    end: '11:00',
    late: '10:10',
  };
  answers['GET /courses/c/attendance/sessions/new'] = { ...blank, classes: [clase] };
  render(<Attendance courseId="c" />);
  await user.click(await screen.findByRole('button', { name: 'Programar una sesión' }));
  await user.click(await screen.findByRole('radio', { name: /Sola, en la clase en vivo/ }));
  expect(screen.queryByLabelText('Día')).toBeNull();
  expect(screen.getByLabelText('Clase en vivo')).toHaveValue('v');
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  expect(sent[0]?.body).toMatchObject({ ...clase, mode: 'LIVE' });
});

it('las que vienen van aparte, la más cercana primero, y se cambian o se quitan', async () => {
  const user = userEvent.setup();
  course.sheets = [
    ...[21, 20, 19, 18, 17].map((d) => row(`s${String(d)}`, `2027-03-${String(d)}`, 'SOON')),
    row('hoy', '2027-03-10', 'OPEN', { ...none, PRESENT: 3 }),
    row('ayer', '2027-03-09', 'ENDED'),
  ];
  render(<Attendance courseId="c" />);
  const coming = (await screen.findByRole('heading', { name: 'Sesiones programadas' }))
    .parentElement as HTMLElement;
  const rows = () => within(coming).getAllByRole('listitem');
  expect(rows()).toHaveLength(5);
  expect(rows()[0]).toHaveTextContent(/10 de marzo.*Abierta ahora · 3 a tiempo/);
  expect(screen.getByText(/Nadie marcó/)).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Ver las 6 sesiones' }));
  expect(rows()).toHaveLength(6);

  await user.click(screen.getByRole('button', { name: /^Cambiar: 17 de marzo/ }));
  await user.click(await screen.findByText('Más opciones'));
  const start = screen.getByLabelText('Se puede marcar desde');
  await user.clear(start);
  await user.type(start, '17:45');
  // Las otras horas acompañan
  expect(screen.getByLabelText('Hasta')).toHaveValue('19:30');
  expect(screen.queryByLabelText(/semanas/)).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Quitar sesión' }));
  await user.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Quitar sesión' }),
  );
  expect(sent).toEqual([{ key: 'DELETE /attendance/s17', body: null }]);
});

it('con alumnos marcados el día queda fijo y dice por qué', async () => {
  const user = userEvent.setup();
  course.sheets = [row('hoy', '2027-03-10', 'OPEN', { ...none, PRESENT: 3 })];
  render(<Attendance courseId="c" />);
  await user.click(await screen.findByRole('button', { name: /^Cambiar: 10 de marzo/ }));
  expect(await screen.findByLabelText('Día')).toHaveAttribute('readonly');
  expect(screen.getByText(/^Ya hay alumnos marcados/)).toBeVisible();
});

it('una lista que cerró se corrige, y dice por qué hay faltas', async () => {
  const user = userEvent.setup();
  course.sheets = [row('ayer', '2027-03-09', 'ENDED', { ...none, ABSENT: 1 })];
  answers['GET /attendance/ayer'] = {
    ...course.sheets[0],
    untouched: false,
    students: [{ id: 'a', name: 'Ana', status: 'ABSENT', reason: '', joined_at: null }],
  };
  render(<Attendance courseId="c" />);
  await user.click(await screen.findByRole('button', { name: /^Abrir/ }));
  expect(await screen.findByText(/quien no marcó quedó con falta/)).toBeVisible();
  expect(screen.queryByLabelText('Día')).toBeNull();
  await user.click(screen.getByRole('radio', { name: 'Asistió' }));
  await user.click(screen.getByRole('button', { name: 'Guardar lista' }));
  expect(sent[0]?.body).toMatchObject({
    id: 'ayer',
    marks: [{ student_id: 'a', status: 'PRESENT', reason: null }],
  });
});

it('el código se proyecta en grande y se cambia solo', async () => {
  vi.useFakeTimers();
  const key = 'GET /attendance/s/code';
  const look = { title: 'Álgebra', session, code: 'K7RT', seconds: 20, marked: 12, total: 30 };
  answers[key] = look;
  render(<RoomScreen sheetId="s" onClose={() => undefined} />);
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(screen.getByText('K7RT')).toBeVisible();
  expect(screen.getByText('Código: K 7 R T')).toBeInTheDocument();
  expect(screen.getByText('12 de 30 ya marcaron')).toBeVisible();
  answers[key] = { ...look, code: 'M3CD', marked: 13 };
  await act(() => vi.advanceTimersByTimeAsync(5000));
  expect(screen.getByText('M3CD')).toBeVisible();
  // Sin conexión no se deja un código que ya no sirve
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('red')));
  await act(() => vi.advanceTimersByTimeAsync(5000));
  expect(screen.queryByText('M3CD')).toBeNull();
  expect(screen.getByRole('alert')).toBeVisible();
});

const mine = {
  id: 's',
  course_id: 'c',
  course: 'Álgebra',
  title: null,
  needs_code: false,
  until: '20:30',
};

it('el alumno marca con un toque y ve que quedó', async () => {
  const user = userEvent.setup();
  answers['GET /learn/attendance'] = [
    mine,
    { ...mine, id: 'z', course_id: 'otro', course: 'Física' },
  ];
  answers['POST /learn/attendance/s'] = { status: 'LATE', already: false };
  render(<MarkMine course="c" />);
  await user.click(await screen.findByRole('button', { name: 'Marcar mi asistencia' }));
  expect(await screen.findByText('Listo: quedaste marcado como tarde.')).toBeVisible();
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.queryByText('Física')).toBeNull();
});

it('en el salón escribe el código; si no es, lo dice junto al campo', async () => {
  const user = userEvent.setup();
  answers['GET /learn/attendance'] = [{ ...mine, needs_code: true }];
  refused = { code: ['Ese código no es el que se ve ahora.'] };
  render(<MarkMine />);
  const button = await screen.findByRole('button', { name: 'Marcar mi asistencia' });
  expect(button).toBeDisabled();
  await user.type(screen.getByLabelText('Código que se ve en el salón'), 'k7rt');
  await user.click(button);
  expect(sent).toEqual([{ key: 'POST /learn/attendance/s', body: { code: 'k7rt' } }]);
  expect(await screen.findByText('Ese código no es el que se ve ahora.')).toBeVisible();
  expect(screen.getByLabelText('Código que se ve en el salón')).toBeInvalid();
});

it('sin ninguna sesión abierta, al alumno no le ocupa sitio', async () => {
  answers['GET /learn/attendance'] = [];
  const { container } = render(<MarkMine />);
  await act(() => Promise.resolve());
  expect(container.textContent).toBe('');
});
