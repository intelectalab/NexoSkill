import { describe, expect, it } from 'vitest';

import { SUGGESTED } from '../institution/pickers';
import { brandColors, brandVariables, formalSide, tints, wasAdjusted } from './brand';
import { adjust, contrast, mix } from './contrast';
import { accents, palette, textPairs } from './palette';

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
    for (const [text = '', bg = ''] of textPairs(palette[scheme]))
      expect(contrast(text, bg), `${text} sobre ${bg}`).toBeGreaterThanOrEqual(4.5);
  });

  it('las opciones en «Vivo», y ninguna es verde ni roja', () => {
    const { light, dark, ink } = palette.options;
    for (const [colors, letter, back] of [
      [light, ink.light, palette.light.surface],
      [dark, ink.dark, palette.dark.surface],
    ] as const)
      for (const color of colors) {
        expect(contrast(letter, color), color).toBeGreaterThanOrEqual(4.5);
        expect(contrast(color, back), color).toBeGreaterThanOrEqual(3);
        const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
        // El verde manda sobre los otros dos; el rojo, también
        expect(g > r * 1.2 && g > b * 1.2, color).toBe(false);
        expect(r > g * 1.8 && r > b * 1.8 && g < 64, color).toBe(false);
      }
  });

  it('el fondo de «Vivo intenso», con los colores de noche encima', () => {
    const { ink, muted, ok, bad, warn, pen } = palette.dark;
    for (const text of [ink, muted, ok, bad, warn, pen])
      expect(contrast(text, palette.show), text).toBeGreaterThanOrEqual(4.5);
  });

  it('las portadas de los cursos', () => {
    for (const world of palette.worlds)
      expect(contrast('#ffffff', world)).toBeGreaterThanOrEqual(4.5);
  });

  it('los mundos del niño, con letra blanca y grande encima', () => {
    const { num, let: letters, for: shapes, ani, pen, bar, ink, gold, sky } = palette.kid;
    for (const world of [num, letters, shapes, ani, pen])
      expect(contrast('#ffffff', world)).toBeGreaterThanOrEqual(3);
    expect(contrast('#ffffff', bar)).toBeGreaterThanOrEqual(4.5);
    for (const back of [gold, sky, '#ffffff'])
      expect(contrast(ink, back)).toBeGreaterThanOrEqual(7);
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
      for (const bg of [tints(color)[scheme], palette[scheme]].flatMap((c) => [
        c.page,
        c.surface,
        c.soft,
      ])) {
        expect(contrast(text, bg), `enlace sobre ${bg}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(fill, bg), `botón sobre ${bg}`).toBeGreaterThanOrEqual(3);
      }
    },
  );

  it.each(['light', 'dark'] as const)(
    'en %s, todo se lee sobre los fondos que salen de su color',
    (scheme) => {
      const own = tints(color)[scheme];
      for (const [text = '', bg = ''] of textPairs({ ...palette[scheme], ...own }))
        expect(contrast(text, bg), `${text} sobre ${bg}`).toBeGreaterThanOrEqual(4.5);
    },
  );

  it('sobre «Vivo intenso» se leen los enlaces y se distinguen los botones', () => {
    expect(contrast(brand.dark.text, palette.show)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(brand.dark.fill, palette.show)).toBeGreaterThanOrEqual(3);
  });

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
