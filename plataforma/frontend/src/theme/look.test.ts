import { expect, it } from 'vitest';

import { accentOf, adjustments, lookVariables, tints } from './brand';
import { contrast } from './contrast';
import { drawnAs, type Look, PLAIN_LOOK, usual } from './look';
import type { Level } from './palette';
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
