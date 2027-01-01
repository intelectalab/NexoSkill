import { expect, it } from 'vitest';

import { contrast } from '../../theme/contrast';
import { palette } from '../../theme/palette';
import { BUILT_IN, type BuiltIn, paints, ratioOf, variablesOf } from '../styles';

/** Con qué colores se dibujan «Relacionar», «Ordenar» y «Clasificar» en cada estilo. Los tres primeros siguen el tema. */
const themes = (base: BuiltIn): Record<string, string>[] => {
  const of = (p: typeof palette.light | typeof palette.dark, surface: string = p.surface) => ({
    ...{ surface, soft: p.soft, ink: p.ink, muted: p.muted },
  });
  if (base === 'INTENSE') return [of(palette.dark), of(palette.dark, palette.show)];
  if (base === 'PLAIN' || base === 'VIVID') return [of(palette.light), of(palette.dark)];
  const made = variablesOf(paints[base], base);
  const at = (name: string) => made[`--color-${name}`] ?? '';
  const ends = [made['--face-from'] ?? '', made['--face-to'] ?? ''];
  return [at('surface'), ...ends].map((surface) => ({
    ...{ surface, soft: at('soft'), ink: at('ink'), muted: at('muted'), edge: at('brand-ink') },
  }));
};

it.each(BUILT_IN)('en «%s» se leen las fichas, los grupos y las ayudas', (base) => {
  for (const c of themes(base)) {
    for (const ground of [c.surface, c.soft])
      for (const text of [c.ink, c.muted])
        expect(contrast(text ?? '', ground ?? '')).toBeGreaterThanOrEqual(ratioOf(base));
    // El borde de un lugar vacío, y el de la ficha tomada
    for (const edge of [c.muted, c.edge ?? c.muted])
      expect(contrast(edge ?? '', c.surface ?? '')).toBeGreaterThanOrEqual(3);
  }
});
