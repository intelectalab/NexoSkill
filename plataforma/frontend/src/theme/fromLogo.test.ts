import { expect, it } from 'vitest';

import { parse } from './contrast';
import { mainColors } from './fromLogo';

/** Una imagen con tantos puntos de cada color. */
const image = (...parts: [string, number, number?][]) =>
  parts.flatMap(([color, times, alpha = 255]) =>
    Array.from({ length: times }, () => [...parse(color), alpha]).flat(),
  );

it('toma los colores del logo, del más presente al menos, sin su fondo', () => {
  expect(mainColors(image(['#ffffff', 500], ['#0b6f5a', 300], ['#e08a00', 90]))).toEqual([
    '#0b6f5a',
    '#e08a00',
  ]);
});

it('junta los tonos vecinos y olvida los bordes suavizados', () => {
  const found = mainColors(image(['#1b57ad', 300], ['#1b5fad', 200], ['#ad1b2f', 4]));
  expect(found).toHaveLength(1);
});

it('un logo negro da su negro; uno blanco o transparente, nada', () => {
  expect(mainColors(image(['#222222', 100], ['#ffffff', 100]))).toEqual(['#222222']);
  expect(mainColors(image(['#ffffff', 100]))).toEqual([]);
  expect(mainColors(image(['#b0124a', 100, 0]))).toEqual([]);
});
