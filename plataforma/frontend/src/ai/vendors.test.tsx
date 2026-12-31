import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { menuOf } from '../institution/menus';
import type { Permission } from '../permissions';
import { PLAIN } from '../template';
import { CreditsPage } from './CreditsPage';
import { OwnKey } from './OwnKey';

const providers = [
  { id: 'anthropic', name: 'Anthropic', begins: 'sk-ant-', pdf: true },
  { id: 'openai', name: 'OpenAI', begins: 'sk-', pdf: true },
  { id: 'deepseek', name: 'DeepSeek', begins: 'sk-', pdf: false },
];
let own: Record<string, unknown> | null;
const sent: Record<string, unknown>[] = [];

beforeEach(() => {
  own = null;
  sent.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, options: RequestInit) => {
      if (url.endsWith('/ai/credits'))
        return Promise.resolve(new Response(JSON.stringify({ data: { open: false } })));
      if (options.method === 'PUT') {
        const body = JSON.parse(options.body as string) as Record<string, unknown>;
        sent.push(body);
        own = {
          provider: body.provider,
          secret_last: 'WXYZ',
          connected_at: '2026-12-30T10:00:00Z',
        };
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({ data: own, open: own !== null, default: 'anthropic', providers }),
        ),
      );
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('se elige el proveedor, y los textos nombran a ese', async () => {
  render(<OwnKey onOpen={vi.fn()} />);
  const who = await screen.findByLabelText('Proveedor');
  expect(who).toHaveValue('anthropic');
  expect(screen.getByText(/en la página de Anthropic/)).toBeInTheDocument();
  await userEvent.selectOptions(who, 'DeepSeek');
  expect(screen.getByText(/en la página de DeepSeek/)).toBeInTheDocument();
  expect(screen.getByText(/DeepSeek no lee PDF/)).toBeInTheDocument();
  await userEvent.selectOptions(who, 'OpenAI');
  expect(screen.queryByText(/no lee PDF/)).toBeNull();
  expect(screen.queryByText(/sk-ant-/)).toBeNull();
  await userEvent.type(screen.getByLabelText('Llave de la cuenta'), 'sk-proj-inventada');
  await userEvent.click(screen.getByRole('button', { name: 'Probar y guardar' }));
  expect(
    await screen.findByText('Conectada con OpenAI. La llave termina en WXYZ.'),
  ).toBeInTheDocument();
  expect(sent[0]).toEqual({
    provider: 'openai',
    secret_key: 'sk-proj-inventada',
    teacher_limit: 300,
  });
});

it('sin la llave del servidor, la administración llega igual a la cuenta propia', async () => {
  const has = (role: 'COORDINATOR' | 'TEACHER', permissions: Permission[] | null) =>
    menuOf({ role, permissions }, { ...PLAIN, ai: false }).map((item) => item.path);
  expect(has('COORDINATOR', null)).toEqual(
    expect.arrayContaining(['/integraciones', '/creditos-ia']),
  );
  expect(has('COORDINATOR', ['courses.edit'])).not.toContain('/creditos-ia');
  expect(has('TEACHER', null)).not.toContain('/creditos-ia');

  render(<CreditsPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Conectar una cuenta de IA' }));
  expect(window.location.pathname).toBe('/integraciones/ia');
});
