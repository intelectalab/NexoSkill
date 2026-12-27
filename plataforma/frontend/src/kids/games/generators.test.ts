import { existsSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { art, stickers } from './art';
import { english, readings, science } from './facts';
import { type Game, gameNames, generators, type Question, rounds, type Shown } from './generators';
import { colors, shapes } from './shapes';
import { follow, type Point, traces } from './traces';
import { stopsOf, worldIds } from './worlds';

/** Siempre los mismos números, para que una falla se pueda repetir. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}
const REPEAT = 1000;
const games = Object.keys(generators) as Game[];
const read = (shown: Shown) =>
  shown.type === 'text' || shown.type === 'phrase' ? shown.value : JSON.stringify(shown);
const total = (sum: string) => sum.split('+').reduce((all, n) => all + Number(n), 0);
const capital = (word: string) => word.charAt(0).normalize('NFD').charAt(0).toUpperCase();
const kinds = ['cat fish duck bear bee', 'apple grapes banana', 'sun moon star'];

/** Resuelve la pregunta con lo que se ve, sin mirar la respuesta que dice el juego: qué opciones son buenas. */
function solve(game: Game, q: Extract<Question, { kind: 'choose' }>): boolean[] {
  const { shown, options, say } = q;
  const number = (good: number) =>
    options.map((o) => o.type === 'text' && o.value === String(good));
  if (shown?.type === 'fraction')
    return options.map((o) => {
      const [up = 0, down = 1] = o.type === 'text' ? o.value.split('/').map(Number) : [];
      return up * shown.parts === shown.taken * down;
    });
  if (shown?.type === 'numbers') {
    const [a = 0, b = 0, c = 0, d = 0] = shown.values;
    return number(b - a === c - b ? d + (d - c) : d * 2);
  }
  if (game === 'equation' && shown?.type === 'text') {
    const [, left = '', right = ''] = /^(.+) = (\d+)$/.exec(shown.value) ?? [];
    return options.map((o) => {
      const x = o.type === 'text' ? +o.value : NaN;
      const n = Number(/\d+/.exec(left)?.[0]);
      return +right === (left.includes('+') ? x + n : left.includes('−') ? x - n : x * n);
    });
  }
  if (game === 'proportion') {
    const [a = 0, b = 0, c = 0] = [...say.matchAll(/\d+/g)].map(Number);
    return number(say.includes('por ciento') ? (a * b) / 100 : (b / a) * c);
  }
  if (game === 'reading')
    return options.map((o) => readings.some((r) => r.ask === say && read(o) === r.right));
  if (game === 'science')
    return options.map((o) => science.some((r) => r.ask === say && read(o) === r.right));
  if (game === 'english' && shown?.type === 'picture')
    return options.map((o) => read(o) === english[shown.drawing]);
  if (shown?.type === 'sum') return number(shown.first + shown.second);
  if (shown?.type === 'group') return number(shown.count - (shown.gone ?? 0));
  if (shown?.type === 'clock')
    return options.map((o) => o.type === 'text' && o.value === `${String(shown.hour)}:00`);
  if (shown?.type === 'word')
    return options.map(
      (o) =>
        o.type === 'text' &&
        o.value.toLowerCase() === stickers[shown.drawing].charAt(shown.hidden) &&
        shown.word === stickers[shown.drawing],
    );
  if (shown?.type === 'row') {
    // Lo que sigue es lo que hay un turno antes, sea de dos o de tres
    const { drawings } = shown;
    const turn = [2, 3].find((n) => drawings.every((d, i) => i < n || d === drawings[i - n])) ?? 0;
    return options.map((o) => o.type === 'picture' && o.drawing === drawings[5 - turn]);
  }
  if (game === 'touch' && shown?.type === 'text')
    return options.map((o) => o.type === 'group' && String(o.count) === shown.value);
  if (game === 'startsWith' && shown?.type === 'text')
    return options.map((o) => o.type === 'picture' && capital(stickers[o.drawing]) === shown.value);
  if (game === 'oddOne') {
    const kind = options.map((o) =>
      kinds.findIndex((k) => o.type === 'picture' && k.split(' ').includes(o.drawing)),
    );
    return kind.map((k) => kind.filter((other) => other === k).length === 1);
  }
  return options.map(
    (o) =>
      o.type === 'shape' &&
      say.includes(shapes[o.shape].name) &&
      (game === 'shape' || say.includes(colors[o.color].name)),
  );
}

it('son los 33 juegos, y cada uno tiene su nombre', () => {
  expect(games).toHaveLength(33);
  expect(new Set(Object.values(gameNames)).size).toBe(33);
});

describe.each(games)('%s', (game) => {
  it.each([0, 1, 2])('una sola respuesta correcta y opciones distintas, edad %i', (ageGroup) => {
    const random = seeded(ageGroup + 7);
    const positions = new Set<number>();
    let options = 0;
    for (let i = 0; i < REPEAT; i++) {
      const q = generators[game](ageGroup, random);
      expect(q.say.split(' ').length).toBeLessThan(12);
      switch (q.kind) {
        case 'choose': {
          options = q.options.length;
          expect(new Set(q.options.map(read)).size).toBe(options);
          expect(options).toBeGreaterThan(1);
          expect(solve(game, q)).toEqual(q.options.map((_, at) => at === q.answer));
          positions.add(q.answer);
          break;
        }
        case 'trace':
          expect(traces[q.glyph].length).toBeGreaterThan(0);
          break;
        case 'sort':
          // Ninguna canasta se queda vacía, y el color de cada cosa es el de la suya
          expect(new Set(q.things.map((t) => t.basket)).size).toBe(q.baskets.length);
          for (const { shown, basket } of q.things)
            if (shown.type === 'shape')
              expect(q.baskets[basket]).toHaveProperty('color', shown.color);
          break;
        case 'shadow':
          expect(new Set(q.drawings).size).toBe(q.drawings.length);
          expect([...q.shadows].sort()).toEqual([...q.drawings].sort());
          break;
        case 'pairs':
          expect(new Set(q.cards).size * 2).toBe(q.cards.length);
          for (const card of q.cards) expect(q.cards.filter((c) => c === card)).toHaveLength(2);
          break;
        case 'order': {
          const inOrder = [...q.things].sort((a, b) => a.place - b.place);
          const sizes = inOrder.map(({ shown }) =>
            shown.type === 'picture' ? (shown.size ?? 0) : shown.type === 'text' ? +shown.value : 0,
          );
          expect(inOrder.map((t) => t.place)).toEqual(sizes.map((_, at) => at));
          for (let at = 1; at < sizes.length; at++)
            expect(sizes[at]).toBeGreaterThan(sizes[at - 1] ?? 0);
          break;
        }
        case 'pop': {
          const goal = /(\S+)\.$/.exec(q.say)?.[1] ?? '';
          expect(q.bubbles.map((b) => b.right)).toEqual(
            q.bubbles.map((b) => (game === 'popSum' ? total(b.text) === +goal : b.text === goal)),
          );
          expect(q.bubbles.filter((b) => b.right)).toHaveLength(3);
          expect(q.bubbles).toHaveLength(6);
          break;
        }
        case 'build':
          expect(q.syllables.join('')).toBe(stickers[q.drawing]);
          expect(new Set(q.pieces).size).toBe(q.pieces.length);
          expect(q.pieces).toHaveLength(q.syllables.length + 1);
          for (const s of q.syllables) expect(q.pieces).toContain(s);
      }
    }
    // La correcta no está siempre en el mismo sitio
    if (options > 0) expect(positions.size).toBe(options);
  });

  it('una partida no repite preguntas ni se queda corta', () => {
    const random = seeded(3);
    const sizes = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const played = rounds(game, i % 3, random);
      sizes.add(played.length);
      const keys = played.map((q) =>
        q.kind === 'choose' ? q.say + JSON.stringify([q.shown, q.options]) : JSON.stringify(q),
      );
      expect(new Set(keys).size).toBe(keys.length);
    }
    expect(sizes.size).toBe(1);
  });
});

it('los de 3 a 5 años cuentan hasta 5', () => {
  const random = seeded(1);
  for (let i = 0; i < REPEAT; i++) {
    const question = generators.count(0, random);
    if (question.kind === 'choose' && question.shown?.type === 'group')
      expect(question.shown.count).toBeLessThanOrEqual(5);
    else expect.unreachable();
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

it('cada mundo tiene sus cinco paradas, todos los juegos se usan y cada dibujo existe', () => {
  const used = new Set<Game>();
  for (const age of [0, 1, 2])
    for (const world of worldIds) {
      expect(stopsOf(age, world).map((s) => s.stop)).toEqual([1, 2, 3, 4, 5]);
      stopsOf(age, world).forEach((s) => used.add(s.game));
    }
  expect([...used].sort()).toEqual([...games].sort());
  for (const code of Object.keys(stickers)) expect(art(code as 'cat'), code).not.toBe('');
});

// Solo donde está el servidor junto al frontend: en el contenedor de desarrollo no
const SERVER = '../app/Modules/Kinder/Domain/Game.php';
it.skipIf(!existsSync(SERVER))('las figuritas son las mismas que reparte el servidor', () => {
  const list = /STICKERS = \[([^\]]+)\]/.exec(readFileSync(SERVER, 'utf8'))?.[1] ?? '';
  expect([...list.matchAll(/'([a-z]+)'/g)].map((m) => m[1])).toEqual(Object.keys(stickers));
});
