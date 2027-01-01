import { readdirSync } from 'node:fs';

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Prompt } from '../api';
import { kinds } from '../kinds';
import { Player } from '../Player';
import { aligned, snapped } from './arrange';
import { backgrounds, drawing, drawingGroups, inks, shapes } from './catalog';
import { type Draft, draw, templates, write } from './draft';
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
  await user.click(screen.getByRole('radio', { name: 'Tocar lo correcto' }));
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

it('varias cosas a la vez se mueven, se acomodan, se duplican y se quitan juntas', async () => {
  const user = userEvent.setup();
  render(
    <Page from={{ ...empty, elements: [draw('dog', 20, 20, 10), draw('cat', 60, 70, 10)] }} />,
  );
  await user.click(button('Elegir varios'));
  for (const name of ['Perro', 'Gato'])
    fireEvent.click(stage().getByRole('button', { name }), { detail: 0 });
  fireEvent.keyDown(stage().getByRole('button', { name: 'Perro' }), { key: 'a', ctrlKey: true });
  const both = within(screen.getByRole('group', { name: '2 elegidos' }));
  fireEvent.keyDown(stage().getByRole('button', { name: 'Perro' }), { key: 'ArrowRight' });
  expect(now.elements.map((e) => e.x)).toEqual([21, 61]);
  await user.click(both.getByRole('button', { name: 'Centrar entre sí, a lo alto' }));
  expect(now.elements.map((e) => e.y)).toEqual([45, 45]);
  await user.click(both.getByRole('button', { name: 'Duplicar' }));
  expect(now.elements).toHaveLength(4);
  // Quedan elegidas las copias
  await user.click(
    within(screen.getByRole('group', { name: '2 elegidos' })).getByRole('button', {
      name: 'Quitar',
    }),
  );
  expect(now.elements).toHaveLength(2);
  fireEvent.keyDown(stage().getByRole('button', { name: 'Perro' }), { key: 'z', ctrlKey: true });
  expect(now.elements).toHaveLength(4);
});

it('un texto se escribe sobre la lámina, y una forma se agrega y se pinta', async () => {
  const user = userEvent.setup();
  render(<Page from={{ ...empty, elements: [write('Hola', 50, 50, 9)] }} />);
  await user.dblClick(stage().getByRole('button', { name: 'Hola' }));
  const words = stage().getByRole('textbox', { name: 'Texto' });
  await user.clear(words);
  await user.type(words, 'Chau');
  expect(now.elements[0]).toMatchObject({ text: 'Chau' });
  await user.click(button('Formas'));
  await user.click(button('Agregar: Estrella'));
  await user.click(button('Rojo'));
  expect(now.elements[1]).toMatchObject({ type: 'shape', shape: 'star', color: 'red', tall: 1 });
  for (const code of Object.keys(shapes)) expect(shapes[code]?.name).toBeTruthy();
});

it('a pantalla completa sigue siendo la misma lámina', async () => {
  const user = userEvent.setup();
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  render(<Page from={{ ...empty, elements: [draw('dog', 20, 20, 10)] }} />);
  await user.click(button('Pantalla completa'));
  expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Perro' })).toBeVisible();
  await user.click(button('Listo'));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(stage().getByRole('button', { name: 'Perro' })).toBeVisible();
});

it('al mover, se pega a lo que tiene cerca; al repartir, deja el mismo espacio', () => {
  const at = (key: string, x: number, y: number) => ({ key, x, y, w: 5, h: 5 });
  expect(snapped([at('a', 49.2, 30)], []).dx).toBeCloseTo(0.8);
  expect(snapped([at('a', 40, 30)], [])).toEqual({ dx: 0, dy: 0, guides: [] });
  // Su borde izquierdo con el borde izquierdo del otro
  const near = snapped([at('a', 20.5, 80)], [at('b', 20, 20)]);
  expect(near.dx).toBeCloseTo(-0.5);
  expect(near.guides.map((g) => g.axis)).toEqual(['x']);
  expect(aligned('left', [at('a', 20, 0), { ...at('b', 40, 0), w: 10 }])).toEqual({
    a: { x: 20 },
    b: { x: 25 },
  });
  expect(aligned('across', [at('a', 10, 0), at('b', 12, 0), at('c', 50, 0)]).b).toEqual({ x: 30 });
});
