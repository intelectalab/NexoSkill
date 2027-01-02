import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Attendance } from '../agenda/Attendance';
import { type Book, type MyGrades, type Weights as Settings } from '../grades/api';
import { AttendanceWeight } from '../grades/AttendanceWeight';
import { GradeBook } from '../grades/GradeBook';
import { CourseMarks } from '../grades/MyGrades';
import { ATTENDANCE, shareOf } from '../grades/Weights';
import { AttendancePage } from './AttendancePage';
import { AttendanceTable } from './AttendanceTable';

let routes: Record<string, unknown>;
const calls: string[] = [];
beforeEach(() => {
  calls.length = 0;
  sessionStorage.clear();
  routes = { '/institution/fields?about=people': { data: [] } };
  vi.stubGlobal('fetch', (url: string) => {
    const key = url.replace('/api/v1', '');
    calls.push(key);
    const found = routes[key];
    return Promise.resolve(
      found === undefined
        ? new Response(JSON.stringify({ message: `Sin ${key}` }), { status: 404 })
        : new Response(JSON.stringify(found), { status: 200 }),
    );
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const counts = { present: 1, late: 1, absent: 0, excused: 0, percent: 100 };
const course = {
  groups: [],
  graded: true,
  percent: 75,
  sessions: [
    { id: 's1', date: '2026-12-01', title: 'Repaso', percent: 50 },
    { id: 's2', date: '2026-12-02', title: null, percent: 100 },
  ],
  people: [
    {
      id: 'ana',
      name: 'Álvarez, Ana',
      marks: { s1: 'LATE', s2: 'PRESENT' },
      ...counts,
      grade: '15 de 20',
    },
    {
      id: 'beto',
      name: 'Bravo, Beto',
      marks: { s1: 'ABSENT' },
      ...counts,
      present: 0,
      late: 0,
      absent: 1,
      percent: 0,
      grade: null,
    },
  ],
};

it('dentro del curso, cada alumno contra cada sesión, con su porcentaje y su Excel', async () => {
  routes['/courses/c/report/attendance'] = { data: course };
  render(<AttendanceTable courseId="c" version="1" />);
  const table = await screen.findByRole('table');
  const ana = within(table).getByRole('row', { name: /Álvarez, Ana/ });
  expect(ana).toHaveTextContent('1 a tiempo · 1 tarde');
  expect(within(ana).getByText('100 %')).toBeVisible();
  expect(within(ana).getByText('15 de 20')).toBeVisible();
  expect(within(ana).getByText('Tarde')).toBeInTheDocument();
  const beto = within(table).getByRole('row', { name: /Bravo, Beto/ });
  expect(within(beto).getByText('Faltó')).toBeInTheDocument();
  expect(within(beto).getByText('Sin marca')).toBeInTheDocument();
  expect(within(table).getByRole('row', { name: /Todo el curso/ })).toHaveTextContent('75 %');
  expect(screen.getByRole('link', { name: 'Descargar para Excel' })).toHaveAttribute(
    'href',
    expect.stringContaining('/courses/c/report/attendance/export'),
  );
});

it('al pasar lista, junto a cada alumno dice cómo va y su nota de hoy', async () => {
  const none = { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0, percent: null };
  routes['/courses/c/attendance'] = {
    data: {
      sheets: [],
      students: [{ id: 'ana', name: 'Ana Álvarez', counts: none }],
      excuses: [],
      classes: [],
    },
  };
  routes['/courses/c/attendance/new'] = {
    data: {
      id: null,
      date: '2026-12-03',
      title: null,
      item_id: null,
      students: [
        { id: 'ana', name: 'Ana Álvarez', status: 'PRESENT', reason: '', joined_at: null },
        { id: 'beto', name: 'Beto Bravo', status: 'PRESENT', reason: '', joined_at: null },
      ],
    },
  };
  routes['/courses/c/report/attendance'] = { data: course };
  render(<Attendance courseId="c" />);
  await userEvent.click(await screen.findByRole('button', { name: 'Pasar lista' }));
  expect(await screen.findByText('Asiste al 100 % · Nota de hoy: 15 de 20')).toBeVisible();
  expect(screen.getByText('Asiste al 0 %')).toBeVisible();
});

const summary = {
  courses: { c: 'Historia', q: 'Química' },
  teachers: { d: 'Díaz, Rosa', p: 'Paz, Luis' },
  groups: [],
  numbers: { percent: 67, sessions: 4, low: 1 },
};
it('la administración ve quién falta más, compara cursos y baja el Excel por mes con lo que eligió', async () => {
  const meta = { total: 1, page: 1, pages: 1 };
  const low = [
    {
      ...counts,
      id: 'ana/c',
      student_id: 'ana',
      course_id: 'c',
      name: 'Álvarez, Ana',
      course: 'Historia',
      percent: 50,
    },
  ];
  routes['/reports/attendance?page=1&view=low&below=70'] = {
    data: { ...summary, rows: low },
    meta,
  };
  routes['/reports/attendance?page=1&view=low&course=c&below=70'] =
    routes['/reports/attendance?page=1&view=low&below=70'];
  routes['/reports/attendance?page=1&view=courses&course=c&below=70'] = {
    data: {
      ...summary,
      rows: [
        {
          ...counts,
          id: 'c',
          title: 'Historia',
          teachers: 'Díaz, Rosa',
          sessions: 3,
          low: 1,
          percent: 80,
        },
      ],
    },
    meta,
  };
  render(<AttendancePage />);
  expect(await screen.findByText('1 alumno por debajo')).toBeVisible();
  expect(screen.getByText('67 %')).toBeVisible();
  await userEvent.selectOptions(screen.getByLabelText('Curso'), 'c');
  await userEvent.click(screen.getByRole('tab', { name: 'Por curso' }));
  const table = await screen.findByRole('table');
  expect(await within(table).findByText('Díaz, Rosa')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Excel por mes (UGEL)' })).toHaveAttribute(
    'href',
    expect.stringContaining('/reports/attendance/months?course=c&below=70'),
  );
});

it('sin listas pasadas lo dice y explica dónde se pasa', async () => {
  routes['/reports/attendance?page=1&view=low&below=70'] = {
    data: { ...summary, numbers: { percent: null, sessions: 0, low: 0 }, rows: [] },
    meta: { total: 0, page: 1, pages: 1 },
  };
  render(<AttendancePage />);
  expect(await screen.findByText(/Todavía no se pasó lista/)).toBeVisible();
  expect(screen.queryByRole('link', { name: /Excel/ })).toBeNull();
});

it('la asistencia nace apagada, y al encenderla trae lo de siempre y su parte de la nota', async () => {
  let now: Settings['attendance'] = null;
  function Form() {
    const [value, setValue] = useState<Settings['attendance']>(null);
    now = value;
    return (
      <AttendanceWeight
        value={value ?? null}
        groups={null}
        share={50}
        errors={{ 'attendance.late': 'De 0 a 100.' }}
        onChange={setValue}
      />
    );
  }
  render(<Form />);
  const check = screen.getByRole('checkbox', { name: /también cuenta/ });
  expect(check).not.toBeChecked();
  expect(screen.queryByLabelText('Peso')).toBeNull();
  await userEvent.click(check);
  expect(now).toEqual({ weight: 10, group: null, present: 100, late: 50, absent: 0 });
  expect(screen.getByText('De 0 a 100.')).toBeVisible();
  await userEvent.click(check);
  expect(now).toBeNull();

  const item = {
    id: 'q',
    type: 'QUIZ' as const,
    title: 'Parcial',
    weight: 30,
    group: 'g',
    substitute: false,
    replaces: null,
  };
  const settings: Settings = {
    mode: 'SINGLE',
    pending: 'EXCLUDE',
    round: false,
    scale_id: null,
    groups: [
      { id: 'g', name: 'G', weight: 80, drop_lowest: 0 },
      { id: 'h', name: 'H', weight: 20, drop_lowest: 0 },
    ],
    items: [item],
    substitute_rule: 'LOWEST',
    can_set_substitute: true,
  };
  expect(shareOf(settings, 'q')).toBe(100);
  const on = {
    ...settings,
    attendance: { weight: 10, group: 'h', present: 100, late: 50, absent: 0 },
  };
  expect(shareOf(on, 'q')).toBe(75);
  expect(shareOf(on, ATTENDANCE)).toBe(25);
  expect(shareOf({ ...on, mode: 'GROUPED' }, ATTENDANCE)).toBe(20);
});

it('en el libro de notas la columna lleva a sus listas, y el alumno la ve sin que parezca una tarea', async () => {
  const cell = (shown: string | null) => ({
    shown,
    input: '',
    passes: true,
    state: 'DONE' as const,
    changed: false,
  });
  const book: Book = {
    published: true,
    scale: { letters: [], max: 20, pass: '11 de 20' },
    items: [
      { id: 'attendance', type: 'ATTENDANCE', title: 'Asistencia', share: 100, substitute: false },
    ],
    students: [
      {
        id: 'ana',
        first_name: 'Ana',
        last_name: 'Álvarez',
        email: null,
        code: null,
        final: { shown: '15 de 20', passes: true },
        cells: { attendance: cell('15 de 20') },
        notes: {},
      },
    ],
  };
  routes['/courses/c/grades'] = { data: book };
  render(<GradeBook courseId="c" />);
  const link = await screen.findByRole('link', { name: /Asistencia.*Sale de las listas/ });
  expect(link).toHaveAttribute('href', '/cursos/c/asistencia');
  cleanup();

  const shown: MyGrades = {
    id: 'c',
    title: 'Historia',
    final: null,
    zero: false,
    pass: '11 de 20',
    needed: { state: 'NONE', grade: null },
    items: [
      {
        id: 'attendance',
        type: 'ATTENDANCE',
        title: 'Asistencia',
        group: null,
        share: 100,
        substitute: false,
        state: 'NONE',
        grade: null,
        note: null,
      },
    ],
  };
  render(<CourseMarks shown={shown} />);
  expect(screen.getByText('Todavía sin clases')).toBeVisible();
  expect(screen.getByRole('link', { name: /Asistencia/ })).toHaveAttribute('href', '/cursos/c');
});
