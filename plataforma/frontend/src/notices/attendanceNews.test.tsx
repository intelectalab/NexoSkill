import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import { AttendanceNews } from './AttendanceNews';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('la institución enciende cada aviso por separado, y si no se guardó vuelve a como estaba', async () => {
  const sent: unknown[] = [];
  let works = true;
  vi.stubGlobal('fetch', (_url: string, init: RequestInit = {}) => {
    if (init.method !== 'PUT')
      return Promise.resolve(Response.json({ data: { arrival: false, absence: false } }));
    const body: unknown = JSON.parse(init.body as string);
    sent.push(body);
    return Promise.resolve(
      works ? Response.json({ data: body }) : Response.json({ message: 'Falló' }, { status: 500 }),
    );
  });
  render(<AttendanceNews />);
  const arrival = await screen.findByRole('checkbox', { name: /Cuando el alumno marca/ });
  const absence = screen.getByRole('checkbox', { name: /Cuando la lista cierra/ });
  expect(arrival).not.toBeChecked();
  expect(absence).not.toBeChecked();
  await userEvent.click(absence);
  expect(await screen.findByText('Guardado.')).toBeVisible();
  expect(sent).toEqual([{ arrival: false, absence: true }]);
  works = false;
  await userEvent.click(arrival);
  await waitFor(() => expect(screen.getByRole('alert')).toBeVisible());
  expect(arrival).not.toBeChecked();
  expect(absence).toBeChecked();
});
