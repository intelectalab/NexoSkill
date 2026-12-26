import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

import { Permissions } from '../permissions';
import type { Board, Criterion, Mark, Work } from './api';
import { RubricForm } from './RubricForm';
import { proposed } from './scoring';
import { shuffled, TaskBoard } from './TaskBoard';
import { texts } from './texts';
import { TaskWork } from './ToGrade';

let routes: Record<string, unknown> = {};
const calls: { route: string; body: unknown }[] = [];
beforeEach(() => {
  calls.length = 0;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit = {}) => {
      const route = `${init.method ?? 'GET'} ${url.replace(/^.*\/api\/v1/, '')}`;
      calls.push({ route, body: typeof init.body === 'string' ? JSON.parse(init.body) : null });
      const found = routes[route];
      return Promise.resolve(
        new Response(JSON.stringify({ data: found ?? null }), {
          status: found === undefined ? 404 : 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    }),
  );
});
const sent = (route: string) => calls.filter((c) => c.route === route).map((c) => c.body);

const levels = [
  { label: 'Clara', points: 4 },
  { label: 'Regular', points: 2 },
  { label: 'Confusa', points: 0 },
];
const mark = (over: Partial<Mark> = {}): Mark => ({
  name: 'Tesis',
  met: false,
  levels,
  chosen: null,
  ...over,
});
const numbers = { letters: [], max: 20, pass: '10.5 de 20', decimals: 1, bands: [] };

it('la rúbrica propone la nota en la escala del curso, solo cuando está completa', () => {
  expect(proposed([mark({ chosen: 0 }), mark()], numbers)).toBeNull();
  expect(proposed([mark({ chosen: 0 }), mark({ chosen: 1 })], numbers)).toBe('15');
  expect(proposed([mark({ levels: [], met: true })], numbers)).toBeNull();
  const letters = {
    ...numbers,
    letters: ['A', 'B'],
    max: null,
    bands: [
      { label: 'A', from: 60 },
      { label: 'B', from: 0 },
    ],
  };
  expect(proposed([mark({ chosen: 1 })], letters)).toBe('B');
});

const work: Work = {
  id: 'w',
  item_id: 'i',
  title: 'Ensayo',
  student: { id: 'a', first_name: 'Ana', last_name: 'Quispe', email: null, code: null },
  team: { name: 'Los cóndores', members: ['Beto Ruiz'] },
  status: 'SUBMITTED',
  text: 'Mi trabajo',
  files: [],
  submitted_at: '2027-01-02T10:00:00Z',
  late_days: 0,
  penalty: 0,
  instructions: 'Escribe',
  criteria: [{ name: 'Tesis', levels }, 'Usa fuentes'],
  marks: [mark(), mark({ name: 'Usa fuentes', levels: [] })],
  feedback: '',
  grade: '',
  final: null,
  scale: numbers,
};

it('tocar un nivel pone la nota, y el docente la puede corregir', async () => {
  routes = {
    'GET /task-works/w': work,
    'GET /to-grade': [],
    'GET /task-comments': ['Cita tus fuentes'],
    'POST /task-works/w/grade': work,
  };
  render(<TaskWork id="w" />);
  await userEvent.click(await screen.findByRole('button', { name: /Regular/ }));
  const grade = screen.getByLabelText('Nota');
  expect(grade).toHaveValue('10');
  expect(screen.getByText(/también Beto Ruiz/)).toBeInTheDocument();
  await userEvent.clear(grade);
  await userEvent.type(grade, '12');
  await userEvent.click(screen.getByRole('checkbox', { name: 'Usa fuentes' }));
  await userEvent.click(await screen.findByText('Cita tus fuentes'));
  await userEvent.click(screen.getByRole('button', { name: texts.work.save }));
  expect(sent('POST /task-works/w/grade')).toEqual([
    { grade: '12', feedback: 'Cita tus fuentes', met: [1], levels: { 0: 1 } },
  ]);
});

it('un criterio de texto gana niveles sin perder su nombre, y vuelve a texto', async () => {
  let value: Criterion[] = ['Tesis'];
  const show = () => (
    <RubricForm value={value} error={undefined} onChange={(next) => (value = next)} />
  );
  const { rerender } = render(show());
  await userEvent.click(screen.getByRole('button', { name: /Poner niveles/ }));
  expect(value[0]).toMatchObject({ name: 'Tesis' });
  rerender(show());
  expect(screen.getAllByLabelText('Puntos')).toHaveLength(4);
  await userEvent.click(screen.getByRole('button', { name: 'Dejarlo sin niveles' }));
  expect(value).toEqual(['Tesis']);
});

it('al azar, los grupos salen parejos y nadie queda fuera', () => {
  const ids = Array.from({ length: 10 }, (_, i) => String(i));
  const teams = shuffled(ids, 4);
  expect(teams.map((x) => x.members.length)).toEqual([4, 3, 3]);
  expect(teams.flatMap((x) => x.members).sort()).toEqual(ids);
});

it('da más plazo a quien se marcó', async () => {
  const student = (id: string, name: string) => ({
    id,
    name,
    status: null,
    late_days: 0,
    work_id: null,
    extension: null,
  });
  const board: Board = {
    due_at: '2027-01-02T10:00:00Z',
    by_team: false,
    late: 'NO',
    students: [student('a', 'Quispe, Ana'), student('b', 'Ruiz, Beto')],
    teams: [],
  };
  routes = { 'GET /courses/c/tasks/i': board, 'PUT /courses/c/tasks/i/extensions': board };
  render(
    <Permissions.Provider value={['grades.change']}>
      <TaskBoard courseId="c" itemId="i" />
    </Permissions.Provider>,
  );
  await userEvent.click(await screen.findByRole('checkbox', { name: 'Marcar a Quispe, Ana' }));
  await userEvent.click(screen.getByRole('button', { name: 'Dar más plazo (1)' }));
  const dialog = within(screen.getByRole('dialog', { hidden: true }));
  await userEvent.type(dialog.getByLabelText('Puede entregar hasta'), '2027-01-05T18:00');
  await userEvent.type(dialog.getByLabelText('Motivo (opcional)'), 'Viaje');
  await userEvent.click(dialog.getByRole('button', { name: 'Dar más plazo', hidden: true }));
  expect(sent('PUT /courses/c/tasks/i/extensions')).toEqual([
    { student_ids: ['a'], due_at: new Date('2027-01-05T18:00').toISOString(), reason: 'Viaje' },
  ]);
});
