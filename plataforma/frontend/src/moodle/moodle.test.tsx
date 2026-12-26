import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { ChooseForMoodle } from './ChooseForMoodle';
import { MoodlePage } from './MoodlePage';

const one = {
  id: 'm',
  name: 'Aula virtual',
  address: 'https://aula.test',
  open: true,
  activities: 1,
  last_used_at: null,
};
let answers: Record<string, (body: unknown) => [number, unknown]>;
const calls: [string, unknown][] = [];

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  calls.length = 0;
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
    const key = `${init.method ?? 'GET'} ${url.replace(/^.*\/api\/v1/, '')}`;
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    calls.push([key, body]);
    const [status, data] = answers[key]?.(body) ?? [404, {}];
    return Promise.resolve(
      new Response(status === 204 ? null : JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('la administración crea el enlace, ve las notas detenidas y corta la conexión con aviso', async () => {
  answers = {
    'GET /moodle': () => [200, { data: [one] }],
    'POST /moodle/link': () => [
      201,
      { data: { url: 'https://x.test/api/v1/lti/register?token=abc', hours: 24 } },
    ],
    'GET /moodle/m/scores': () => [
      200,
      {
        data: [
          {
            id: 's',
            person: 'Participante M-4F2A1C',
            activity: 'Práctica 1',
            state: 'STOPPED',
            grade: null,
            at: null,
            problem: 'Moodle respondió 503.',
          },
        ],
      },
    ],
    'POST /moodle/m/scores': () => [200, { data: { count: 1 } }],
    'PUT /moodle/m': () => [200, { data: [{ ...one, open: false }] }],
  };
  render(<MoodlePage />);
  expect(await screen.findByText('Nadie entró todavía', { exact: false })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Crear el enlace' }));
  expect(
    await screen.findByDisplayValue('https://x.test/api/v1/lti/register?token=abc'),
  ).toBeTruthy();
  expect(screen.getByText(/Sirve una sola vez y vence en 24 horas/)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Notas enviadas' }));
  expect(await screen.findByText('No se pudo enviar')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Volver a enviar' }));
  expect(await screen.findByText('Se están enviando otra vez.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));

  fireEvent.click(screen.getByRole('button', { name: 'Cortar' }));
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByText(/sus notas se conservan/)).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cortar' }));
  expect(await screen.findByText('Conexión cortada')).toBeTruthy();
  expect(calls).toContainEqual(['PUT /moodle/m', { open: false }]);
});

it('el docente elige una actividad y se le dice que vuelva a Moodle', async () => {
  answers = {
    'POST /moodle-choice/look': () => [
      200,
      {
        data: {
          moodle: 'Aula virtual',
          courses: [
            {
              id: 'c',
              title: 'Geografía',
              items: [{ id: 'i', type: 'QUIZ', title: 'Práctica 1' }],
            },
          ],
        },
      },
    ],
    'POST /moodle-choice': () => [204, null],
  };
  render(<ChooseForMoodle code="abc" onLeave={() => undefined} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Usar esta: Práctica 1' }));
  expect(await screen.findByText('Listo. Ya puedes volver a Moodle')).toBeTruthy();
  expect(calls).toContainEqual([
    'POST /moodle-choice',
    { code: 'abc', course_id: 'c', item_id: 'i' },
  ]);
});

it('si el código venció lo dice y deja seguir', async () => {
  answers = {
    'POST /moodle-choice/look': () => [
      410,
      { errors: { code: ['Vuelve a empezar desde Moodle.'] } },
    ],
  };
  const leave = vi.fn();
  render(<ChooseForMoodle code="abc" onLeave={leave} />);
  expect(await screen.findByText('Vuelve a empezar desde Moodle.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Ir a mis cursos' }));
  await waitFor(() => expect(leave).toHaveBeenCalled());
});
