import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Bell } from './Bell';
import { CourseReminders, Reminders } from './Reminders';

const calls: { method: string; path: string; body: unknown }[] = [];
let answers: Record<string, unknown>;

afterEach(cleanup);
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  calls.length = 0;
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    const path = url.replace(/^.*\/api\/v1/, '');
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    calls.push({ method, path, body });
    const data =
      method === 'PUT' ? { ...(answers[path] as object), ...(body as object) } : answers[path];
    return Promise.resolve(Response.json({ data }));
  });
});

it('la institución elige qué se recuerda y con cuánta anticipación', async () => {
  answers = { '/reminders': { hours: [72, 24], due: true, path: true, teacher: true, week: true } };
  render(<Reminders />);
  expect(await screen.findByRole('checkbox', { name: '3 días antes' })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: '7 días antes' })).not.toBeChecked();
  await userEvent.click(screen.getByRole('checkbox', { name: '3 días antes' }));
  await userEvent.click(screen.getByRole('checkbox', { name: '7 días antes' }));
  await userEvent.click(screen.getByRole('checkbox', { name: /los lunes/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Guardado.');
  expect(calls.at(-1)?.body).toEqual({
    hours: [24, 168],
    due: true,
    path: true,
    teacher: true,
    week: false,
  });
  await userEvent.click(screen.getByRole('checkbox', { name: /lo que está por cerrar/ }));
  expect(screen.queryByRole('checkbox', { name: '1 día antes' })).toBeNull();
});

it('el docente los apaga en su curso; si la institución los apagó, no aparece', async () => {
  answers = {
    '/courses/c/reminders': { on: true, institution: true },
    '/courses/d/reminders': { on: true, institution: false },
  };
  const { rerender } = render(<CourseReminders courseId="c" />);
  await userEvent.click(await screen.findByRole('checkbox'));
  await waitFor(() => expect(calls.at(-1)).toMatchObject({ method: 'PUT', body: { on: false } }));
  expect(screen.getByRole('checkbox')).not.toBeChecked();
  rerender(<CourseReminders key="d" courseId="d" />);
  await waitFor(() => expect(calls.at(-1)?.path).toBe('/courses/d/reminders'));
  expect(screen.queryByRole('checkbox')).toBeNull();
});

it('el aviso dice qué se puede hacer con él', async () => {
  answers = {
    '/notices': {
      unread: 1,
      items: [
        {
          id: 'n',
          kind: 'REMINDER',
          title: '«Parcial»: se cierra hoy a las 12:00',
          body: 'Llevas 7 de 10 preguntas en Física I. Te faltan 3.',
          path: '/cursos/c/i',
          at: '2026-12-21T15:00:00Z',
          read: false,
          severity: 'URGENT',
          action: 'Continuar',
        },
      ],
    },
  };
  render(<Bell />);
  await userEvent.click(await screen.findByRole('button', { name: /1/ }));
  await userEvent.click(screen.getByRole('button', { name: /Te faltan 3.*Continuar/ }));
  expect(location.pathname).toBe('/cursos/c/i');
});
