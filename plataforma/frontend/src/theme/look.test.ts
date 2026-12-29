import { readFileSync } from 'node:fs';

import { expect, it } from 'vitest';

import {
  accentOf,
  adjustments,
  barOf,
  brandColors,
  doorVariables,
  lookVariables,
  tints,
} from './brand';
import { contrast } from './contrast';
import {
  childLook,
  drawnAs,
  FONTS,
  type Look,
  PLAIN_LOOK,
  shapeOf,
  shapeVariables,
  sizeOf,
  usual,
} from './look';
import { type Level, palette } from './palette';
import { presets } from './presets';
import { readStyles } from './readStyles';

const FRAMES = ['#ffffff', '#000000', '#ffd21f', '#d6246e', '#12372a', '#1f2937', '#8fb8ff'];

it.each(FRAMES)('con la barra %s todo se lee', (frame) => {
  const look: Look = { ...PLAIN_LOOK, frame, accent: '#102a43' };
  const v = lookVariables('#0b5fb3', 'COVER', look);
  expect(contrast(v['--color-frame'] ?? '', '#ffffff')).toBeGreaterThanOrEqual(9);
  expect(contrast(v['--color-frame-muted'] ?? '', v['--color-frame'] ?? '')).toBeGreaterThan(4.5);
  const accent = accentOf('#0b5fb3', look);
  expect(contrast(accent?.fill ?? '', accent?.ink ?? '')).toBeGreaterThanOrEqual(4.5);
  for (const scheme of ['light', 'dark'] as const) {
    const { page, surface, soft, ink, muted } = tints('#0b5fb3', frame)[scheme];
    for (const bg of [page, surface, soft])
      for (const text of [ink, muted]) expect(contrast(text, bg)).toBeGreaterThanOrEqual(4.5);
  }
});

it('avisa qué colores movió, y ninguno si se leen', () => {
  expect(
    adjustments('#ffd21f', { ...PLAIN_LOOK, frame: '#ffffff', accent: '#000000' }).map(
      (a) => a.part,
    ),
  ).toEqual(['color', 'frame', 'accent']);
  for (const { color, frame, accent } of Object.values(usual))
    expect(adjustments(color, { ...PLAIN_LOOK, frame, accent })).toEqual([]);
});

it('el aspecto elegido no cambia el del jardín', () => {
  const look: Look = { ...PLAIN_LOOK, edition: 'COMPACT' };
  expect(drawnAs('SCHOOL', look)).toBe('COMPANY');
  expect(drawnAs('KINDER', look)).toBe('KINDER');
  expect((Object.keys(usual) as Level[]).map((level) => drawnAs(level))).toEqual(
    Object.keys(usual),
  );
});

it('lee colores, letra y bordes de un manual de marca o de un CSS', () => {
  expect(readStyles('#0b5fb3, #0a2a4d, #5fd0c5')).toEqual({
    color: '#0b5fb3',
    frame: '#0a2a4d',
    accent: '#5fd0c5',
  });
  expect(
    readStyles(
      'body{font-family:"Open Sans",sans-serif;color:#222} .b{background:rgb(214, 36, 110);border-radius:16px}',
    ),
  ).toEqual({ color: '#d6246e', frame: '#222222', font: 'Open Sans', corners: 'ROUND' });
  expect(readStyles('Nuestros valores son la puntualidad y el respeto.')).toEqual({});
});

const HARD = ['#ffffff', '#000000', '#ffd21f', '#d6246e', '#12372a', '#8a8a8a'];
it.each(HARD)('con %s de fondo, de cajas, de texto y de barra, todo se lee', (one) => {
  const look: Look = { ...PLAIN_LOOK, page: one, box: one, ink: one, bar: one, door_color: one };
  const { page, surface, soft, ink, muted } = tints('#0b5fb3', null, look).light;
  for (const bg of [page, surface, soft]) {
    expect(contrast(ink, bg)).toBeGreaterThanOrEqual(7);
    expect(contrast(muted, bg)).toBeGreaterThanOrEqual(4.5);
  }
  for (const state of ['ok', 'bad', 'warn', 'lock', 'pen'] as const)
    for (const bg of [page, surface])
      expect(contrast(palette.light[state], bg)).toBeGreaterThanOrEqual(4.5);
  const bar = barOf(one);
  expect(contrast(bar.ink, bar.fill)).toBeGreaterThanOrEqual(6.5);
  expect(contrast(bar.ink, bar.soft)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(doorVariables(look)['--color-side'] ?? '', '#ffffff')).toBeGreaterThanOrEqual(
    6.5,
  );
  // Los botones y enlaces se ajustan contra el fondo elegido, no contra el de siempre
  const { light } = brandColors('#0b5fb3', null, look);
  for (const bg of [page, surface, soft])
    expect(contrast(light.text, bg)).toBeGreaterThanOrEqual(4.5);
});

it('los estilos listos se leen sin mover sus fondos, y solo usan lo que la plataforma trae', () => {
  for (const [name, { brand_color, look }] of Object.entries(presets)) {
    expect([name, adjustments(brand_color, look).filter((a) => a.part !== 'color')]).toEqual([
      name,
      [],
    ]);
    for (const font of [look.font, look.titles]) if (font) expect(FONTS).toContain(font);
  }
});

it('la letra, los bordes y el espacio van a sus variables, y el niño conserva su pantalla', () => {
  const look: Look = {
    ...PLAIN_LOOK,
    frame: '#0a2a4d',
    font: 'Inter',
    titles: 'Lora',
    corners: 'SQUARE',
    buttons: 'ROUND',
    space: 'COMPACT',
    size: 'LARGE',
    page: '#fdf6ec',
  };
  const v = lookVariables('#0b5fb3', 'COVER', look);
  expect(v['--font-sans']).toContain('Inter');
  expect(v['--font-display']).toContain('Lora');
  expect(v['--radius-button']).toBe('9999px');
  expect(v['--radius-2xl']).toBe('0.25rem');
  expect(v['--spacing']).toBe('0.23rem');
  expect(sizeOf(look)).toBe('109.375%');
  expect(childLook(look)).toEqual({ ...PLAIN_LOOK, frame: '#0a2a4d' });
});

it('las instituciones de antes conservan su letra y sus bordes; las nuevas estrenan los de ahora', () => {
  const css = readFileSync('src/index.css', 'utf8');
  const both = (level: Level) =>
    [shapeOf(level, true), shapeOf(level)].map((s) => `${s.font} ${s.corners}`);
  expect(both('ACADEMY')).toEqual(['Poppins ROUND', 'Inter MEDIUM']);
  expect(both('HIGHER')).toEqual(['Source Sans 3 MEDIUM', 'Inter SOFT']);
  expect(both('CENTER')).toEqual(['Work Sans MEDIUM', 'Work Sans SOFT']);
  expect(both('COMPANY')).toEqual(['Archivo SOFT', 'Archivo SQUARE']);
  expect(both('SCHOOL')).toEqual(['Nunito ROUND', 'Nunito ROUND']);
  // La hoja de estilos dice lo mismo en los dos casos
  for (const level of ['ACADEMY', 'HIGHER', 'CENTER', 'COMPANY'] as const)
    for (const classic of [true, false]) {
      const mark = classic ? ':is\\(\\[data-classic\\], \\[data-classic\\] \\*\\)' : '';
      const block =
        new RegExp(`\\[data-level='${level}'\\]${mark} \\{([^}]+)\\}`).exec(css)?.[1] ?? '';
      const { font, corners } = shapeOf(level, classic);
      for (const [name, value] of Object.entries(shapeVariables({ ...PLAIN_LOOK, corners })))
        expect(block).toContain(`${name}: ${value};`);
      if (!classic || level === 'ACADEMY' || level === 'HIGHER')
        expect(block).toContain(`'${font}`);
    }
});
