import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import { Posts } from './Posts';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('la categoría de un artículo se elige, o se escribe una nueva ahí mismo', async () => {
  const post = {
    id: 'p1',
    slug: 'uno',
    title: 'Uno',
    summary: 'Resumen',
    category: 'Novedades',
    body: 'Texto',
    image: null,
    published_at: null,
  };
  let saved: unknown = null;
  vi.stubGlobal('fetch', (_: string, init: RequestInit) => {
    if (typeof init.body === 'string') saved = JSON.parse(init.body);
    return Promise.resolve(new Response(JSON.stringify({ data: [post], id: 'p1' })));
  });
  render(<Posts />);
  await userEvent.click(await screen.findByRole('button', { name: 'Editar: Uno' }));
  expect(screen.getByLabelText('Categoría')).toHaveValue('Novedades');
  await userEvent.selectOptions(screen.getByLabelText('Categoría'), 'Nueva categoría');
  await userEvent.type(screen.getByLabelText('Cómo se llama'), 'Guías');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
  await waitFor(() => expect(saved).toMatchObject({ category: 'Guías' }));
});
