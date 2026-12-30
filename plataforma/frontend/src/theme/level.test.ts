import { expect, it } from 'vitest';

import { applyAges, looksHere } from './level';
import { levelNames } from './levelNames';
import { drawnAs, EDITIONS, editionOf, PLAIN_LOOK, shapeVariables } from './look';

it('fuera de una institución se ofrecen todos los aspectos', () => {
  expect(looksHere()).toEqual(levelNames);
});

it('dentro, solo los afines a su tipo, y siempre el que ya estaba elegido', () => {
  applyAges('CENTER');
  expect(Object.keys(looksHere(''))).toEqual(['HIGHER', 'ACADEMY', 'CENTER', 'COMPANY']);
  expect(Object.keys(looksHere('KINDER'))).toContain('KINDER');
  expect(Object.keys(looksHere('KINDER'))).not.toContain('PRIMARY');
  applyAges('SCHOOL');
  expect(Object.keys(looksHere(null))).toEqual(['KINDER', 'PRIMARY', 'SCHOOL']);
});

it('si da cursos para otras edades, todos', () => {
  applyAges('SCHOOL', true);
  expect(looksHere()).toEqual(levelNames);
});

it('cada tipo tiene su aspecto, y elegir otro no cambia el del jardín', () => {
  for (const level of ['PRIMARY', 'SCHOOL', 'HIGHER', 'ACADEMY', 'CENTER', 'COMPANY'] as const)
    expect(drawnAs('SCHOOL', { ...PLAIN_LOOK, edition: editionOf(level) })).toBe(level);
  for (const edition of EDITIONS)
    expect(drawnAs('KINDER', { ...PLAIN_LOOK, edition })).toBe('KINDER');
});

it('una letra sin pesos medios conserva la negrita en lo fuerte', () => {
  expect(shapeVariables({ ...PLAIN_LOOK, font: 'Lato' })['--font-weight-label']).toBe('700');
  expect(shapeVariables({ ...PLAIN_LOOK, font: 'Inter' })['--font-weight-label']).toBeUndefined();
});
