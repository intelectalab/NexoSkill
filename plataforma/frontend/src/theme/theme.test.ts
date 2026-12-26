import { describe, expect, it } from 'vitest';

import { SUGGESTED } from '../institution/pickers';
import { brandColors, brandVariables, formalSide, wasAdjusted } from './brand';
import { adjust, contrast, mix } from './contrast';
import { accents, type Level, levels, palette, textPairs } from './palette';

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
  it.each(Object.keys(levels) as Level[])('%s', (level) => {
    for (const scheme of ['light', 'dark'] as const) {
      for (const [text = '', bg = ''] of textPairs(levels[level][scheme])) {
        expect(contrast(text, bg), `${text} sobre ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('las portadas de los cursos', () => {
    for (const world of palette.worlds)
      expect(contrast('#ffffff', world)).toBeGreaterThanOrEqual(4.5);
  });

  it('los acentos', () => {
    for (const { fill, ink } of Object.values(accents))
      expect(contrast(ink, fill)).toBeGreaterThanOrEqual(7);
  });

  it('la etiqueta', () => {
    expect(contrast(palette.label.ink, palette.label.background)).toBeGreaterThanOrEqual(7);
  });
});

describe.each(BRANDS)('con el color %s', (color) => {
  const brand = brandColors(color);

  it.each(['light', 'dark'] as const)(
    'en %s, el texto se lee y el botón se distingue',
    (scheme) => {
      const { fill, onFill, text } = brand[scheme];

      expect(contrast(fill, onFill), 'texto del botón').toBeGreaterThanOrEqual(4.5);
      for (const bg of Object.values(levels).flatMap((l) => [
        l[scheme].page,
        l[scheme].surface,
        l[scheme].soft,
      ])) {
        expect(contrast(text, bg), `enlace sobre ${bg}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(fill, bg), `botón sobre ${bg}`).toBeGreaterThanOrEqual(3);
      }
    },
  );

  it('y también sobre el tono sobrio del diseño formal', () => {
    expect(contrast('#ffffff', formalSide(color))).toBeGreaterThanOrEqual(10);
  });

  it('el marco es bien oscuro, y se lee también con lo elegido encima', () => {
    const vars = brandVariables(color);
    const frame = vars['--color-frame'] ?? '';
    expect(contrast('#ffffff', frame)).toBeGreaterThanOrEqual(14);
    expect(contrast(vars['--color-frame-muted'] ?? '', frame)).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#ffffff', mix(frame, '#ffffff', 0.12))).toBeGreaterThanOrEqual(7);
  });

  it('el menú se lee sobre su forro', () => {
    const muted = brandVariables(color)['--color-side-muted'] ?? '';
    expect(contrast('#ffffff', brand.side)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(muted, brand.side)).toBeGreaterThanOrEqual(4.5);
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
