import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

import { PLAIN } from '../template';
import type { Institution } from './api';
import { Setup } from './Setup';

const calls: { key: string; body: unknown }[] = [];
const onClose = vi.fn();
const saved = vi.fn();

function Page() {
  const [institution, setInstitution] = useState<Institution>({
    name: 'Colegio Uno',
    brand_color: '#15497a',
    level: 'SCHOOL',
    style: 'COVER',
    needs_setup: true,
    logo: null,
  });
  return (
    <Setup
      institution={institution}
      onSaved={(changes) => {
        saved(changes);
        setInstitution((now) => ({ ...now, ...changes }));
      }}
      onClose={onClose}
    />
  );
}

const start = () => {
  vi.stubGlobal('scrollTo', () => undefined);
  vi.stubGlobal('fetch', (url: string, { method, body }: RequestInit) => {
    calls.push({
      key: `${String(method)} ${url.replace('/api/v1', '')}`,
      body: typeof body === 'string' ? JSON.parse(body) : null,
    });
    return Promise.resolve(
      new Response(JSON.stringify({ data: { login_title: 'Hola', login_text: null } })),
    );
  });
  render(<Page />);
};
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

afterEach(() => {
  cleanup();
  calls.length = 0;
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it('se arma paso a paso, y sin logo también', async () => {
  start();
  expect(screen.getAllByRole('radio')).toHaveLength(7);
  await userEvent.click(screen.getByRole('radio', { name: /Primaria/ }));
  await press('Seguir');
  await press('Seguir sin logo');
  await press('Usar el color #2f6b2f');
  await press('Seguir');
  await userEvent.click(screen.getByRole('radio', { name: /Sobrio/ }));
  await press('Seguir');
  await userEvent.type(screen.getByRole('textbox'), 'Hola');
  await press('Crear mi sitio');

  expect(await screen.findByRole('heading', { name: 'Tu sitio está listo' })).toBeInTheDocument();
  const look = { brand_color: '#2f6b2f', level: 'PRIMARY', style: 'FORMAL' };
  expect(calls).toEqual([
    { key: 'PUT /institution/appearance', body: look },
    { key: 'PUT /institution/entrance', body: { login_title: 'Hola', login_text: null } },
    { key: 'POST /institution/setup', body: null },
  ]);
  expect(saved).toHaveBeenCalledWith({ ...look, login_title: 'Hola', login_text: null });
  await press('Entrar a mi sitio');
  expect(onClose).toHaveBeenCalledOnce();
});

it('volver atrás conserva lo elegido', async () => {
  start();
  await userEvent.click(screen.getByRole('radio', { name: /Empresa/ }));
  await press('Seguir');
  await press('Atrás');
  expect(screen.getByRole('radio', { name: /Empresa/ })).toBeChecked();
});

it('se puede dejar para después', async () => {
  start();
  await press('Dejarlo para después');
  expect(onClose).toHaveBeenCalledOnce();
  expect(calls).toEqual([{ key: 'POST /institution/setup', body: null }]);
});

it('la que vende sigue con sus cursos y sus precios', async () => {
  start();
  const template = { ...PLAIN, words: { ...PLAIN.words, teachers: 'instructores' }, off: [] };
  const plain = globalThis.fetch;
  vi.stubGlobal('fetch', (url: string, init: RequestInit) =>
    url.endsWith('/appearance')
      ? Promise.resolve(new Response(JSON.stringify({ data: { template } })))
      : plain(url, init),
  );
  await userEvent.click(screen.getByRole('radio', { name: /Centro de capacitación/ }));
  await press('Seguir');
  await press('Seguir sin logo');
  await press('Seguir');
  await press('Seguir');
  await press('Crear mi sitio');
  await screen.findByRole('heading', { name: 'Tu sitio está listo' });
  expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual([
    'Crear tus cursos',
    'Ponerles precio',
    'Agregar instructores',
    'Agregar alumnos',
  ]);
});
