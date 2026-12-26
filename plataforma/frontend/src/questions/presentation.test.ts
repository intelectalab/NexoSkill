import { expect, it } from 'vitest';

import { lookOf } from './presentation';

const options = (...texts: string[]) => ({
  options: texts.map((text, i) => ({ id: String(i), text })),
});
const long = 'Una opción que pasa de las cuarenta letras permitidas';
const formula = '\\(\\frac{\\sqrt[3]{8} + \\sqrt{16}}{\\int_0^1 x^2 \\, dx}\\)';

it.each([
  ['dos cortas', options('Sí', 'No'), 'GRID'],
  ['cuatro cortas', options('Lima', 'Cusco', 'Puno', 'Ica'), 'GRID'],
  ['seis cortas', options('1', '2', '3', '4', '5', '6'), 'GRID'],
  ['una de 40 justas', options('x'.repeat(40), 'No'), 'GRID'],
  ['una de 41', options('x'.repeat(41), 'No'), 'LIST'],
  ['dos con una larga', options('Sí', long), 'LIST'],
  ['cuatro con una larga', options('Lima', 'Cusco', long, 'Ica'), 'LIST'],
  ['seis largas', options(long, long, long, long, long, long), 'LIST'],
  // Una fórmula cuenta como 12, por largo que sea su código
  ['con fórmulas', options(formula, '`sqrt(16) + 1000/2`'), 'GRID'],
  ['cuatro fórmulas en una', options([formula, formula, formula, formula].join(' '), 'No'), 'LIST'],
  ['las marcas no cuentan', options(`**${'x'.repeat(38)}**`, 'No'), 'GRID'],
])('opciones: %s', (_, prompt, look) => {
  expect(lookOf('single', prompt)).toBe(look);
  expect(lookOf('multi', prompt)).toBe(look);
});

it('verdadero o falso va en dos fichas grandes solo con una afirmación', () => {
  const statements = (n: number) => ({ statements: Array.from({ length: n }, () => ({})) });
  expect(lookOf('tf', statements(1))).toBe('TILES');
  expect(lookOf('tf', statements(3))).toBe('LIST');
});

it('los demás tipos conservan su dibujo', () => {
  expect(lookOf('param_single', options('1', '2'))).toBe('LIST');
  expect(lookOf('numeric', {})).toBe('LIST');
});
