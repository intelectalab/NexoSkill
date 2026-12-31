import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { OwnFieldsPage } from '../institution/api';
import { OwnFieldsDialog } from '../institution/people/OwnFieldsDialog';
import { AskedInterest, AskForm } from '../leads/AskForm';
import { Catalog } from './Catalog';

const course = (id: string, category: string) => ({
  id,
  title: `Curso ${id}`,
  summary: null,
  goals: null,
  category,
  difficulty: null,
  cover: null,
  sections: [],
  price: '90.00',
  parts: 1,
  modules: null,
  free: 0,
  trial: false,
  enrolled: false,
  order: null,
  closed: null,
  with_key: null,
  featured: false,
});
let calls: [string, unknown][] = [];
let mine: string | null = null;
let page: OwnFieldsPage;
const catalog = () => ({
  areas: [],
  data: [course('uno', 'Naturales'), course('dos', 'Humanidades')],
  bundles: [],
  plans: [],
  subscription: null,
  interest: { name: '¿Qué te interesa?', choices: ['Ciencias', 'Letras'], mine },
  for_you: mine === 'Ciencias' ? ['uno'] : [],
});
beforeEach(() => {
  calls = [];
  mine = null;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '')}`;
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as object) : null;
    calls.push([key, body]);
    if (key === 'PUT /catalog/interest') mine = (body as { choice: string | null }).choice;
    const answer = key.includes('/own-fields/')
      ? page
      : key.endsWith('/catalog') || key.endsWith('/interest')
        ? catalog()
        : { data: [] };
    return Promise.resolve(new Response(JSON.stringify(answer)));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('«Para ti» aparece recién al elegir qué le interesa, y el catálogo sigue completo', async () => {
  render(<Catalog />);
  const choice = await screen.findByLabelText('¿Qué te interesa?');
  expect(screen.queryByRole('heading', { name: 'Para ti' })).toBeNull();
  await userEvent.selectOptions(choice, 'Ciencias');
  const mineTitle = await screen.findByRole('heading', { name: 'Para ti' });
  const section = mineTitle.closest('section') as HTMLElement;
  expect(section).toHaveTextContent('Porque elegiste Ciencias.');
  expect(within(section).getByText('Curso uno')).toBeVisible();
  expect(within(section).queryByText('Curso dos')).toBeNull();
  expect(screen.getByRole('heading', { name: '¿Qué quieres aprender?' })).toBeVisible();
  await userEvent.selectOptions(screen.getByLabelText('¿Qué te interesa?'), 'Todavía no elijo');
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Para ti' })).toBeNull());
  expect(calls.at(-1)).toEqual(['PUT /catalog/interest', { choice: null }]);
});

it('el dato que recomienda une cada opción con sus categorías; la que se llama igual ya viene unida', async () => {
  page = {
    asks_birth_date: true,
    categories: [
      { id: 'k1', name: 'Ciencias' },
      { id: 'k2', name: 'Química' },
    ],
    data: [
      {
        id: 'f1',
        name: '¿Qué te interesa?',
        kind: 'CHOICE',
        choices: ['Ciencias', 'Letras'],
        required: false,
        seen: false,
        recommends: false,
        links: [],
      },
    ],
  };
  render(
    <OwnFieldsDialog
      about="people"
      page={page}
      onSaved={() => undefined}
      onClose={() => undefined}
    />,
  );
  await userEvent.click(screen.getByRole('checkbox', { name: /Sirve para recomendar cursos/ }));
  await userEvent.click(screen.getByText('Ciencias: Ciencias'));
  expect(screen.getByText('Letras: ninguna')).toBeVisible();
  const first = screen.getByText('Ciencias: Ciencias').closest('details') as HTMLElement;
  await userEvent.click(within(first).getByRole('checkbox', { name: 'Química' }));
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(calls[0]?.[1]).toMatchObject({
    fields: [
      {
        id: 'f1',
        recommends: true,
        links: [
          { choice: 'Ciencias', category: 'k1' },
          { choice: 'Ciencias', category: 'k2' },
        ],
      },
    ],
  });
});

it('quien pide información dice qué le interesa, si quiere', async () => {
  const send = vi.fn(() => Promise.resolve());
  render(
    <AskedInterest value={{ name: '¿Qué te interesa?', choices: ['Ciencias'] }}>
      <AskForm send={send} country="PE" />
    </AskedInterest>,
  );
  await userEvent.selectOptions(screen.getByLabelText('¿Qué te interesa? (opcional)'), 'Ciencias');
  await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ choice: 'Ciencias' }));
});
