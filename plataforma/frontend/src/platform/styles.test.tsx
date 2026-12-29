import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import { PLAIN_LOOK } from '../theme/look';
import { presets } from '../theme/presets';
import { StylePage } from './StylePage';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('el equipo parte de un estilo listo, lo guarda en la institución y en sus estilos', async () => {
  const one = {
    id: 'i1',
    name: 'Academia Uno',
    level: 'ACADEMY',
    own_brand: false,
    brand_color: '#3d46c9',
    style: 'COVER',
    look: PLAIN_LOOK,
  };
  const sent: { key: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace(/^.*\/platform/, '')}`;
    const body = init.body ? (JSON.parse(init.body as string) as Record<string, unknown>) : {};
    if (init.body) sent.push({ key, body });
    const answer = key.endsWith('/styles')
      ? key.startsWith('POST')
        ? [{ id: 's1', ...body }]
        : []
      : { ...one, ...body };
    return Promise.resolve(new Response(JSON.stringify({ data: answer })));
  });
  render(<StylePage id="i1" />);
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Estilo de Academia Uno' }),
  ).toBeInTheDocument();
  expect(screen.getByText(/no trae marca propia/)).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: /Campus/ }));
  expect(screen.getByText(/«Campus» puesto/)).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText('Nombre del estilo'), 'Institutos');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar este estilo' }));
  expect(await screen.findByRole('button', { name: 'Quitar «Institutos»' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Guardar marca' }));
  expect(await screen.findByText(/verán el cambio/)).toBeInTheDocument();
  expect(sent).toEqual([
    { key: 'POST /styles', body: { name: 'Institutos', ...presets.Campus } },
    { key: 'PUT /institutions/i1/style', body: presets.Campus },
  ]);
});
