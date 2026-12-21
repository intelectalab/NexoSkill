import { describe, expect, it } from 'vitest';

import { SUGGESTED } from '../institution/Appearance';
import { brandColors, wasAdjusted } from './brand';
import { adjust, contrast } from './contrast';
import { palette, textPairs } from './palette';

// Colores de institución reales y difíciles: claros, oscuros, saturados y grises.
const BRANDS = [
  '#b0124a',
  '#ffd400',
  '#ffffff',
  '#000000',
  '#00a3e0',
  '#7fff00',
  '#ff6600',
  '#1d3557',
  '#808080',
  '#e63946',
  '#2a142b',
  '#f7f3f7',
];

describe('la paleta fija se lee en los dos temas', () => {
  it.each(['light', 'dark'] as const)('%s', (scheme) => {
    for (const [text = '', bg = ''] of textPairs(palette[scheme])) {
      expect(contrast(text, bg), `${text} sobre ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('el menú lateral', () => {
    expect(contrast(palette.side.ink, palette.side.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.side.muted, palette.side.background)).toBeGreaterThanOrEqual(4.5);
  });
});

describe.each(BRANDS)('con el color %s', (color) => {
  const brand = brandColors(color);

  it.each(['light', 'dark'] as const)(
    'en %s, el texto se lee y el botón se distingue',
    (scheme) => {
      const { fill, onFill, text } = brand[scheme];
      const { page, surface, soft } = palette[scheme];

      expect(contrast(fill, onFill), 'texto del botón').toBeGreaterThanOrEqual(4.5);
      for (const bg of [page, surface, soft]) {
        expect(contrast(text, bg), `enlace sobre ${bg}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(fill, bg), `botón sobre ${bg}`).toBeGreaterThanOrEqual(3);
      }
    },
  );

  it('se distingue en el menú lateral', () => {
    expect(contrast(brand.side, palette.side.background)).toBeGreaterThanOrEqual(3);
  });
});

it('un color que ya se lee bien no cambia, y uno que no, sí', () => {
  expect(wasAdjusted('#7a1f6b')).toBe(false);
  expect(wasAdjusted('#ffd400')).toBe(true);
});

it.each(SUGGESTED)('el color sugerido %s no necesita ajuste', (color) => {
  expect(wasAdjusted(color)).toBe(false);
});

it('ajustar se queda lo más cerca posible del original', () => {
  const adjusted = adjust('#ffd400', ['#ffffff'], 4.5, '#000000');
  expect(contrast(adjusted, '#ffffff')).toBeGreaterThanOrEqual(4.5);
  expect(contrast(adjusted, '#ffffff')).toBeLessThan(4.9);
});
