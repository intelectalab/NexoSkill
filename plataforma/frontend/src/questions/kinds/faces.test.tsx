import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ComponentType, useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Image } from '../images';
import { kinds } from './index';

const picture = (id: string, more: Partial<Image> = {}): Image => ({
  id,
  ratio: 1.5,
  url: `/api/v1/files/${id}?small=1`,
  alt: `Foto ${id}`,
  author: 'NexoSkill',
  license: 'OWN',
  source: '',
  ...more,
});

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string) =>
    Promise.resolve(
      new Response(
        JSON.stringify(
          url.includes('/free/open')
            ? { data: { open: false } }
            : { data: [picture('gallina')], meta: { total: 1, page: 1, pages: 1 } },
        ),
      ),
    ),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Props = Record<string, unknown>;
const Play = (kind: string) => kinds[kind]?.Play as unknown as ComponentType<Props>;

function Editing({ kind, said, errors = {} }: { kind: string; said: Props[]; errors?: Props }) {
  const view = kinds[kind];
  const [value, setValue] = useState(view?.empty);
  const Form = view?.Form as unknown as ComponentType<Props>;
  return (
    <Form
      value={value}
      errors={errors}
      onChange={(next: Props) => {
        said.push(next);
        setValue(next);
      }}
    />
  );
}

it.each([
  ['memory_pairs', 'Carta 1', 'pairs', 'a', 'b'],
  ['recall_cards', 'Frente 1', 'cards', 'front', 'back'],
])(
  '%s: un lado lleva imagen, texto o las dos cosas, y se le quita',
  async (kind, label, list, side, other) => {
    const user = userEvent.setup();
    const said: Props[] = [];
    render(<Editing kind={kind} said={said} />);
    const last = () => (said.at(-1)?.[list] as Props[])[0];
    await user.click(screen.getByRole('button', { name: `Poner imagen: ${label}` }));
    await user.click(screen.getByRole('tab', { name: 'Mis imágenes' }));
    await user.click(await screen.findByRole('button', { name: 'Usar: Foto gallina' }));
    expect(last()).toEqual({
      [side]: '',
      [other]: '',
      pictures: { [side]: { image: picture('gallina') } },
    });
    expect(screen.getByRole('img', { name: 'Foto gallina' })).toBeInTheDocument();
    // Con imagen, el texto ya no hace falta, pero se puede
    await user.type(screen.getByLabelText(`${label} (opcional)`), 'X');
    expect(last()).toMatchObject({ [side]: 'X', pictures: { [side]: {} } });
    await user.click(screen.getByRole('button', { name: `Quitar la imagen: ${label}` }));
    expect(last()).toEqual({ [side]: 'X', [other]: '' });
  },
);

it('los errores del servidor salen en su lado', () => {
  render(
    <Editing
      kind="memory_pairs"
      said={[]}
      errors={{ 'pairs.0.b': 'Misma imagen.', 'pairs.1.pictures.a.image': 'Ya no está.' }}
    />,
  );
  expect(screen.getByText('Misma imagen.')).toBeInTheDocument();
  expect(screen.getByText('Ya no está.')).toBeInTheDocument();
});

it('memoria con imágenes: todas las cartas miden igual, y la tapada no dice nada', () => {
  const Board = Play('memory_pairs');
  const hidden = { found: false, text: null };
  const cards = [
    { found: false, text: '', image: picture('1') },
    { found: false, text: 'Vaca', image: picture('2', { author: 'Rosa', license: 'CC_BY' }) },
    ...Array.from({ length: 14 }, () => hidden),
  ];
  const { container } = render(
    <Board
      prompt={{ total: 8, pictures: true }}
      board={{ tries: 0, found: 0, cards }}
      onMove={vi.fn()}
      closed={false}
    />,
  );
  const items = [...container.querySelectorAll('li')];
  expect(items).toHaveLength(16);
  // El tamaño lo pone la carta, no lo que lleva dentro
  expect(new Set(items.map((li) => li.className))).toEqual(new Set(['relative aspect-[4/5]']));
  for (const li of items) expect(within(li).getByRole('button').className).toContain('absolute');
  // Ocho parejas caben de a cuatro en un teléfono
  expect(items[0]?.parentElement?.className).toContain('grid-cols-4');
  expect(screen.getByRole('button', { name: 'Carta 1: Foto 1' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Carta 2: Vaca, Foto 2' })).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: /tapada/ })).toHaveLength(14);
  expect(container.querySelectorAll('li img')).toHaveLength(2);
  // De la que es de otro se dice de quién es
  expect(screen.getByText(/Rosa/)).toBeInTheDocument();
  expect(screen.queryByText(/NexoSkill/)).toBeNull();
});

it('una ficha muestra la imagen de su reverso al voltearla, y la solución las trae todas', () => {
  const Card = Play('recall_cards');
  const board = { turn: 0, known: 0, front: '', back: null as string | null };
  const front = { image: picture('señal') };
  const props = { prompt: { total: 3, pictures: true }, onMove: vi.fn(), closed: false };
  const view = render(<Card {...props} board={{ ...board, pictures: { front } }} />);
  expect(screen.getByRole('img', { name: 'Foto señal' })).toBeInTheDocument();
  const back = { image: picture('detalle') };
  view.rerender(<Card {...props} board={{ ...board, back: 'Pare', pictures: { front, back } }} />);
  expect(screen.getByRole('img', { name: 'Foto detalle' })).toBeInTheDocument();
  expect(screen.getByText('Pare')).toBeInTheDocument();
  view.unmount();

  const Solution = kinds.recall_cards?.Solution as unknown as ComponentType<Props>;
  render(
    <Solution
      prompt={{ total: 3 }}
      solution={{ cards: [{ front: '', back: 'Pare', pictures: { front } }] }}
    />,
  );
  expect(screen.getByRole('listitem')).toHaveTextContent('→Pare');
  expect(screen.getByRole('img', { name: 'Foto señal' })).toBeInTheDocument();
});
