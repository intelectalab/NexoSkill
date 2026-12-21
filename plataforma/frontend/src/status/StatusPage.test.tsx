import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import { StatusPage } from './StatusPage';

const reply = (ok: boolean) =>
  new Response(
    JSON.stringify({
      data: {
        ok,
        services: [
          { code: 'database', ok: true },
          { code: 'math', ok },
        ],
      },
    }),
    { status: ok ? 200 : 503 },
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('muestra cada servicio cuando todo funciona', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(true)));
  render(<StatusPage />);
  expect(screen.getByRole('status')).toHaveTextContent('Comprobando…');
  expect(await screen.findByText('Todo funciona.')).toBeInTheDocument();
  expect(screen.getByText('Base de datos')).toBeInTheDocument();
});

it('dice qué servicio está caído', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(false)));
  render(<StatusPage />);
  expect(await screen.findByText('Hay servicios sin responder.')).toBeInTheDocument();
  expect(screen.getByText('Matemática').closest('li')).toHaveTextContent('Sin respuesta');
});

it('si el servidor no responde, lo dice y permite reintentar', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(new Response('<html>', { status: 502 }))
    .mockResolvedValueOnce(reply(true));
  vi.stubGlobal('fetch', fetchMock);
  render(<StatusPage />);
  expect(await screen.findByText(/No se pudo consultar el servidor/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Comprobar de nuevo' }));
  expect(await screen.findByText('Todo funciona.')).toBeInTheDocument();
});
