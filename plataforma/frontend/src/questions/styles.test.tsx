import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { guideFor } from '../institution/guides';
import { itemFor } from '../institution/menus';
import { PLAIN } from '../template';
import { contrast } from '../theme/contrast';
import { applyLevel } from '../theme/level';
import { FaceFields } from './FaceFields';
import { kinds } from './kinds';
import type { AnyKind } from './kinds/define';
import { type Face, FaceContext, faceOf } from './presentation';
import { StylesPage } from './StylesPage';
import {
  BUILT_IN,
  draw,
  forgetStyles,
  looksLikeVerdict,
  type OwnStyle,
  type Paint,
  paints,
  ratioOf,
  unread,
  variablesOf,
} from './styles';

const own: OwnStyle = {
  id: '01a00000-0000-7000-8000-000000000001',
  name: 'Aniversario',
  base: 'NEON',
  paint: { ...paints.NEON, background: '#102a43' },
};
let calls: { key: string; body: unknown }[] = [];
let list: OwnStyle[] = [];

beforeEach(() => {
  calls = [];
  list = [];
  forgetStyles();
  applyLevel('ACADEMY', false);
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const method = init.method ?? 'GET';
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as object) : undefined;
    calls.push({ key: `${method} ${url.replace('/api/v1', '')}`, body });
    if (method === 'POST') list = [...list, { ...own, ...body }];
    if (method === 'DELETE') list = list.map((s) => ({ ...s, paint: null }));
    return Promise.resolve(new Response(JSON.stringify({ data: list })));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const varOf = (vars: Record<string, string>, name: string) => vars[`--color-${name}`] ?? '';

it.each(BUILT_IN)('en %s se lee todo: opciones, avisos, resultado, reloj y botones', (base) => {
  const paint = paints[base];
  expect(unread(paint, base)).toEqual({});
  const vars = variablesOf(paint, base);
  const v = (name: string) => varOf(vars, name);
  const least = ratioOf(base);
  const grounds = [paint.background, paint.background2 ?? paint.background, v('soft')];
  const pairs: [string, string][] = [
    ...['ink', 'muted', 'ok', 'bad', 'warn', 'pen', 'lock', 'brand-ink'].flatMap((name) =>
      grounds.map((bg): [string, string] => [v(name), bg]),
    ),
    ...(['ok', 'bad', 'warn'] as const).flatMap((name): [string, string][] => [
      [v(name), v(`${name}-soft`)],
      [v('ink'), v(`${name}-soft`)],
    ]),
    [v('ink'), v('mark')],
    [v('on-brand'), v('brand')],
    [v('on-accent'), v('accent')],
    [v('hero-ink'), v('hero')],
    [v('face-ink'), v('face')],
    [v('face-ink'), v('face-on')],
    ...[1, 2, 3, 4, 5, 6].map((n): [string, string] => [v('on-opt'), v(`opt-${String(n)}`)]),
  ];
  for (const [text, bg] of pairs)
    expect(contrast(text, bg), `${text} sobre ${bg}`).toBeGreaterThanOrEqual(least);
});

it('un color que no se lee trae el más parecido que sí, igual que en el servidor', () => {
  const near = (change: Partial<Paint>) => unread({ ...paints.NEON, ...change }, 'NEON');
  // Los mismos casos de tests/Feature/QuestionStylesTest.php
  expect(near({ background: '#6a6a80', accent: '#ffffff', ink: '#e8e8f0' })).toEqual({
    background: '#67677c',
  });
  expect(near({ accent: '#553388' })).toEqual({ accent: '#8870ac' });
  expect(near({ options: ['#22d3ff', '#7a1f3d', '#b8f53d', '#ffc92e'] })).toEqual({
    'options.1': '#a6697d',
  });
  expect(unread({ ...paints.GRADIENT, background2: '#ffffff' }, 'GRADIENT')).toHaveProperty(
    'background2',
  );
  expect(unread({ ...paints.CONTRAST, accent: '#1d5fc4' }, 'CONTRAST')).toHaveProperty('accent');
});

it('reconoce el verde y el rojo, y no los demás', () => {
  expect(['#0f704a', '#1f7347', '#bf2c36', '#ff0000'].every(looksLikeVerdict)).toBe(true);
  expect(
    [...paints.VIVID.options, '#a3258a', '#000000', '#8a8a8a', '#ffc92e'].some(looksLikeVerdict),
  ).toBe(false);
});

it('uno propio se dibuja con sus colores, y uno quitado con los del que partió', () => {
  expect(draw(own.id, [own])).toMatchObject({ base: 'NEON', tone: 'SOLID', big: true });
  expect(JSON.stringify(draw(own.id, [own]).box.style)).toContain('#102a43');
  expect(draw(own.id, [{ ...own, paint: null }])).toEqual(draw('NEON', null));
  expect(draw(own.id, [{ ...own, base: 'INTENSE', paint: null }]).box).toEqual({
    'data-face': 'INTENSE',
  });
  expect(draw(own.id, null).tone).toBe('PLAIN');
});

const four = ['Lima', 'Cusco', 'Puno', 'Ica'].map((text, i) => ({ id: String(i), text }));
it('los siete, y uno propio, van con las cuatro maquetas, y siempre con su letra', async () => {
  forgetStyles([own]);
  const { Answer } = kinds.single as AnyKind;
  for (const style of [...BUILT_IN, own.id])
    for (const layout of ['AUTO', 'TILES', 'GRID', 'LIST'] as const) {
      const onChange = vi.fn();
      render(
        <FaceContext value={faceOf({ layout, style })}>
          <Answer
            prompt={{ options: four }}
            value={null}
            onChange={onChange}
            disabled={false}
            discarded={[]}
          />
        </FaceContext>,
      );
      for (const letter of 'ABCD') screen.getByText(letter);
      await userEvent.click(screen.getByRole('radio', { name: /Puno/ }));
      expect(onChange).toHaveBeenCalledWith({ selected: '2' });
      cleanup();
    }
});

function Fields({ start = {} }: { start?: Partial<Face> }) {
  const [face, setFace] = useState(faceOf(start));
  return (
    <>
      <FaceFields
        courseId="c"
        picked={[]}
        value={face}
        onChange={(next) => setFace({ ...face, ...next })}
      />
      <output>{`${face.style} ${face.layout}`}</output>
    </>
  );
}

it('los dos campos se eligen en recuadros con la misma pregunta, también con el teclado', async () => {
  list = [own];
  render(<Fields />);
  const styles = within(screen.getByRole('radiogroup', { name: 'Estilo' }));
  await styles.findByRole('radio', { name: 'Aniversario' });
  // El lector de pantalla oye los nombres y nada de lo que hay en las miniaturas
  expect(
    styles.getAllByRole('radio').map((r) => (r as HTMLInputElement).labels?.[0]?.textContent),
  ).toEqual([
    'Sobrio',
    'Vivo',
    'Vivo intenso',
    'Neón',
    'Pastel',
    'Degradado',
    'Contraste alto',
    'Aniversario',
  ]);
  const samples = document.querySelectorAll('[data-face]');
  expect(samples).toHaveLength(12);
  expect(new Set([...samples].map((s) => s.textContent)).size).toBe(1);
  samples.forEach((s) => {
    expect(s).toHaveAttribute('aria-hidden', 'true');
    expect(s).toHaveAttribute('inert');
  });
  expect(styles.getByRole('radio', { name: 'Sobrio' })).toBeChecked();

  await userEvent.click(styles.getByRole('radio', { name: 'Sobrio' }));
  await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
  screen.getByText('NEON AUTO');
  screen.getByText(/^Fondo casi negro/);
  await userEvent.click(screen.getByRole('radio', { name: 'En lista' }));
  screen.getByText('NEON LIST');
  // Los estilos se muestran con la maqueta elegida, y las maquetas con el estilo
  const layouts = screen.getByRole('radiogroup', { name: 'Cómo se ven las opciones' });
  expect(layouts.querySelectorAll('[data-face="NEON"]')).toHaveLength(4);
  await userEvent.click(styles.getByRole('radio', { name: 'Aniversario' }));
  screen.getByText(`${own.id} LIST`);
});

it('con uno que ya se quitó aparece marcado aquel del que partió', async () => {
  list = [{ ...own, paint: null }];
  render(<Fields start={{ style: own.id }} />);
  await waitFor(() => expect(screen.getByRole('radio', { name: 'Neón' })).toBeChecked());
  expect(screen.queryByRole('radio', { name: 'Aniversario' })).toBeNull();
});

it('crear uno: parte de Neón, avisa del color que no se lee, ofrece otro y guarda', async () => {
  const user = userEvent.setup();
  render(<StylesPage />);
  await screen.findByText(/^Todavía no hay estilos propios/);
  await user.click(screen.getByRole('button', { name: 'Crear un estilo' }));
  await user.click(screen.getByRole('radio', { name: 'Neón' }));
  await user.type(screen.getByLabelText('Nombre'), 'Aniversario');
  const code = async (name: string, color: string) => {
    const field = screen.getByRole('textbox', { name: new RegExp(name) });
    await user.clear(field);
    await user.type(field, color);
  };
  await code('Fondo', '#102a43');
  await code('Reloj', '#553388');
  screen.getByText('Con este color no se lee bien.');
  expect(screen.getByRole('button', { name: 'Guardar el estilo' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: /el más parecido que sí se lee$/ }));
  expect(screen.queryByText('Con este color no se lee bien.')).toBeNull();
  // Las opciones van pintadas enteras: ahí el verde no se confunde con nada
  await code('Opción B', '#3ddc6b');
  expect(screen.queryByText(/correcto/)).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Guardar el estilo' }));
  await screen.findByRole('heading', { name: 'Aniversario' });
  expect(calls.at(-1)).toMatchObject({
    key: 'POST /question-styles',
    body: { name: 'Aniversario', base: 'NEON', paint: { background: '#102a43' } },
  });

  await user.click(screen.getByRole('button', { name: 'Quitar: Aniversario' }));
  screen.getByText(/se verá con el estilo «Neón»/);
  await user.click(screen.getByRole('button', { name: 'Quitar' }));
  await screen.findByText(/^Todavía no hay estilos propios/);
});

it('en un estilo de tarjeta blanca avisa si una opción es verde o roja, y deja guardar', async () => {
  const user = userEvent.setup();
  render(<StylesPage />);
  await user.click(await screen.findByRole('button', { name: 'Crear un estilo' }));
  const field = screen.getByRole('textbox', { name: /Opción B/ });
  await user.clear(field);
  await user.type(field, '#1f7347');
  screen.getByText(/«correcto» o «incorrecto»/);
  expect(screen.getByRole('button', { name: 'Guardar el estilo' })).toBeEnabled();
});

it('la pantalla se abre por su dirección, solo quien administra, y tiene su autoayuda', () => {
  const level = { ...PLAIN, level: 'SCHOOL' as const };
  expect(itemFor({ role: 'COORDINATOR', permissions: null }, '/estilos', level).path).toBe(
    '/estilos',
  );
  expect(itemFor({ role: 'COORDINATOR', permissions: [] }, '/estilos', level).path).toBe('/');
  expect(itemFor({ role: 'TEACHER', permissions: null }, '/estilos', level).path).toBe('/');
  expect(guideFor('COORDINATOR', '/estilos')?.steps).toHaveLength(3);
});
