import { readdirSync } from 'node:fs';

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Prompt } from '../api';
import { kinds } from '../kinds';
import { Player } from '../Player';
import { backgrounds, drawing, drawingGroups, inks } from './catalog';
import { type Draft, templates } from './draft';
import { Editor } from './Editor';

beforeEach(() => {
  Element.prototype.scrollIntoView = () => undefined;
});
afterEach(cleanup);

const empty: Draft = { background: 'white', image: null, elements: [] };
let now: Draft;
const onStem = vi.fn();
function Page({ from, errors = {} }: { from: Draft; errors?: Record<string, string> }) {
  const [draft, setDraft] = useState(from);
  return (
    <Editor
      value={draft}
      onChange={(next) => {
        now = next;
        setDraft(next);
      }}
      errors={errors}
      onStem={onStem}
    />
  );
}
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const stage = () => within(screen.getByRole('group', { name: 'Lámina' }));

it('cada dibujo tiene su nombre y cada nombre su dibujo', () => {
  const files = readdirSync('src/questions/board/drawings').map((f) => f.replace('.svg', ''));
  const named = drawingGroups.flatMap((g) => Object.keys(g.drawings));
  expect(named.sort()).toEqual(files.sort());
  for (const code of named) expect(drawing(code).url, code).toBeTruthy();
});

it('las plantillas usan dibujos, fondos y colores que existen, y se pueden responder', () => {
  for (const { name, make } of templates) {
    const { background, elements } = make();
    expect(backgrounds[background], name).toBeDefined();
    const places = elements.filter((e) => e.role === 'target').map((e) => e.key);
    for (const e of elements) {
      if (e.type === 'drawing') expect(drawing(e.drawing ?? '').url, e.drawing).toBeTruthy();
      else expect(inks[e.color ?? ''], e.color).toBeDefined();
      if (e.role !== 'decor') expect(e.size).toBeGreaterThanOrEqual(e.type === 'text' ? 6 : 12);
      if (e.role === 'move' && places.length > 1) expect(places).toContain(e.to);
    }
    const roles = elements.map((e) => e.role);
    expect(places.length > 0 ? roles.includes('move') : roles.includes('correct'), name).toBe(true);
  }
});

it('el docente arma una lámina sin arrastrar, y puede deshacer', async () => {
  const user = userEvent.setup();
  render(<Page from={empty} />);
  await user.click(button('Dibujos'));
  await user.type(screen.getByLabelText('Buscar un dibujo'), 'arbol');
  await user.click(button('Agregar: Árbol'));
  await user.clear(screen.getByLabelText('Buscar un dibujo'));
  await user.click(button('Agregar: Gato'));
  await user.selectOptions(screen.getByLabelText('¿Qué hace?'), 'correct');
  expect(now.elements).toMatchObject([
    { drawing: 'tree', role: 'decor' },
    { drawing: 'cat', role: 'correct' },
  ]);
  // No queda encima de lo que ya había
  expect(now.elements[1]).not.toMatchObject({ x: now.elements[0]?.x, y: now.elements[0]?.y });

  const { x = 0 } = now.elements[0] ?? {};
  stage().getByRole('button', { name: 'Árbol' }).focus();
  await user.keyboard('{ArrowRight}{ArrowRight}{Shift>}{ArrowRight}{/Shift}');
  expect(now.elements[0]).toMatchObject({ x: x + 7 });
  await user.click(button('Deshacer'));
  expect(now.elements[0]).toMatchObject({ x });
  await user.click(button('Rehacer'));
  expect(now.elements[0]).toMatchObject({ x: x + 7 });

  stage().getByRole('button', { name: 'Gato' }).focus();
  await user.keyboard('{Delete}');
  expect(now.elements).toHaveLength(1);
  expect(screen.getByRole('status')).toHaveTextContent('Se quitó: Gato');
});

it('con varios lugares pide a dónde va cada cosa, y si quita el lugar se olvida', async () => {
  const user = userEvent.setup();
  render(<Page from={empty} />);
  await user.click(button('Cada uno a su casa'));
  expect(onStem).toHaveBeenLastCalledWith('Lleva a cada animal al lugar donde vive.');
  await user.click(stage().getByRole('button', { name: 'Vaca' }));
  await user.selectOptions(screen.getByLabelText('¿A dónde va?'), '3. Nido');
  const cow = () => now.elements.find((e) => e.drawing === 'cow');
  expect(cow()?.to).toBe(now.elements.find((e) => e.drawing === 'nest')?.key);
  await user.click(stage().getByRole('button', { name: 'Nido' }));
  await user.click(button('Quitar'));
  expect(cow()?.to).toBeNull();
});

it('arrastrar mueve según el tamaño de la lámina, y se guarda una sola vez al soltar', () => {
  const from: Draft = templates[0]?.make() ?? empty;
  render(<Page from={from} />);
  const sheet = screen.getByRole('group', { name: 'Lámina' });
  sheet.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 400, height: 300 }) as unknown as DOMRect;
  const cat = stage().getByRole('button', { name: 'Gato' });
  now = from;
  fireEvent.pointerDown(cat, { button: 0, clientX: 320, clientY: 198 });
  fireEvent.pointerMove(window, { clientX: 280, clientY: 168 });
  expect(now).toBe(from);
  fireEvent.pointerUp(window, { clientX: 280, clientY: 168 });
  expect(now.elements.find((e) => e.drawing === 'cat')).toMatchObject({ x: 70, y: 56 });
});

it('dice qué cosa tiene un problema', async () => {
  const user = userEvent.setup();
  const from: Draft = templates[0]?.make() ?? empty;
  render(<Page from={from} errors={{ 'elements.1.size': 'Hazlo más grande.' }} />);
  await user.click(button('Perro: Hazlo más grande.'));
  expect(screen.getByRole('group', { name: 'Perro' })).toBeVisible();
});

it('una lámina de tocar deja marcar una sola cosa, y no dice cuál es la correcta', async () => {
  const user = userEvent.setup();
  const onCheck = vi.fn(() => new Promise<never>(() => undefined));
  const thing = (id: string, drawing: string, x: number) => ({
    id,
    type: 'drawing',
    drawing,
    x,
    y: 50,
    size: 20,
    turn: 0,
  });
  const prompt = {
    stem: 'Toca el pez',
    background: 'sea',
    image: null,
    elements: [thing('s', 'sun', 10), thing('a', 'dog', 40), thing('b', 'fish', 80)],
    items: ['a', 'b'],
    targets: [],
    many: false,
  } as unknown as Prompt;
  render(<Player kind="board" prompt={prompt} response={null} result={null} onCheck={onCheck} />);
  // El sol solo adorna
  expect(screen.queryByRole('button', { name: 'Sol' })).toBeNull();
  await user.click(button('Perro'));
  await user.click(button('Pez'));
  expect(button('Perro')).toHaveAttribute('aria-pressed', 'false');
  await user.click(button('Comprobar'));
  expect(onCheck).toHaveBeenCalledWith({ selected: ['b'] });
  expect(kinds.board).toBeDefined();
});
