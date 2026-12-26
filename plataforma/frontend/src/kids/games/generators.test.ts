import { existsSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { art, stickers } from './art';
import { type Game, generators, rounds, type Shown } from './generators';
import { follow, type Point, traces } from './traces';
import { stopsOf, worldIds } from './worlds';

/** Siempre los mismos números, para que una falla se pueda repetir. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}
/** Lo que se cuenta en la lámina, sin mirar la respuesta que dice el juego. */
const amount = (shown: Shown) =>
  shown.type === 'number'
    ? shown.value
    : shown.type === 'group'
      ? shown.count
      : shown.first + shown.second;
const REPEAT = 1000;

describe.each(Object.keys(generators) as Game[])('%s', (game) => {
  it.each([0, 1])('una sola respuesta correcta y opciones distintas, edad %i', (ageGroup) => {
    const random = seeded(ageGroup + 7);
    const positions = new Set<number>();
    for (let i = 0; i < REPEAT; i++) {
      const question = generators[game](ageGroup, random);
      expect(question.say.split(' ').length).toBeLessThan(12);
      if (question.kind === 'trace') {
        expect(traces[question.glyph].length).toBeGreaterThan(0);
        continue;
      }
      const values = question.options.map(amount);
      expect(values).toHaveLength(3);
      expect(new Set(values).size).toBe(3);
      expect(values.filter((v) => v === amount(question.shown))).toHaveLength(1);
      expect(values[question.answer]).toBe(amount(question.shown));
      expect(Math.min(...values)).toBeGreaterThanOrEqual(1);
      positions.add(question.answer);
    }
    // La correcta no está siempre en el mismo sitio
    if (positions.size > 0) expect(positions.size).toBe(3);
  });

  it('una partida no repite preguntas', () => {
    const random = seeded(3);
    for (let i = 0; i < 200; i++) {
      const played = rounds(game, 0, random);
      expect(played).toHaveLength(game.startsWith('trace') ? 3 : 4);
      const keys = played.map((q) => JSON.stringify(q.kind === 'trace' ? q.glyph : q.shown));
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
});

it('los de 3 a 5 años cuentan hasta 5', () => {
  const random = seeded(1);
  for (let i = 0; i < REPEAT; i++) {
    const question = generators.count(0, random);
    if (question.kind === 'choose') expect(amount(question.shown)).toBeLessThanOrEqual(5);
  }
});

it.each(Object.entries(traces) as [string, Point[][]][])(
  'el trazo de %s se completa con el dedo, y no saltando al final',
  (_, strokes) => {
    for (const stroke of strokes) {
      const reached = stroke.reduce((at, point) => follow(stroke, at, point), 0);
      expect(reached).toBe(stroke.length);
      for (const [x, y] of stroke) {
        expect(Math.min(x, y)).toBeGreaterThan(5);
        expect(Math.max(x, y)).toBeLessThan(95);
      }
      const end = stroke.at(-1) ?? [0, 0];
      const start = stroke[0] ?? [0, 0];
      if (Math.hypot(end[0] - start[0], end[1] - start[1]) > 12)
        expect(follow(stroke, 0, end)).toBe(0);
    }
  },
);

it('cada parada es de una de las cinco, y cada dibujo existe', () => {
  for (const age of [0, 1, 2])
    for (const world of worldIds)
      for (const { stop } of stopsOf(age, world)) expect([1, 2, 3, 4, 5]).toContain(stop);
  for (const code of Object.keys(stickers)) expect(art(code as 'cat'), code).not.toBe('');
});

// Solo donde está el servidor junto al frontend: en el contenedor de desarrollo no
const SERVER = '../app/Modules/Kinder/Domain/Game.php';
it.skipIf(!existsSync(SERVER))('las figuritas son las mismas que reparte el servidor', () => {
  const list = /STICKERS = \[([^\]]+)\]/.exec(readFileSync(SERVER, 'utf8'))?.[1] ?? '';
  expect([...list.matchAll(/'([a-z]+)'/g)].map((m) => m[1])).toEqual(Object.keys(stickers));
});
