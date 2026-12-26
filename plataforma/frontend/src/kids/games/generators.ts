import type { Sticker } from './art';
import type { Glyph } from './traces';

/** Un número al azar entre 0 y 1. En las pruebas se fija. */
export type Random = () => number;

/** Lo que se dibuja: un número grande, un grupo de dibujos iguales o dos grupos que se suman. */
export type Shown =
  | { type: 'number'; value: number }
  | { type: 'group'; drawing: Sticker; count: number }
  | { type: 'sum'; drawing: Sticker; first: number; second: number };

export type Question =
  /** Tocar la respuesta entre varias. */
  | { kind: 'choose'; say: string; shown: Shown; options: Shown[]; answer: number }
  /** Escribir con el dedo. */
  | { kind: 'trace'; say: string; glyph: Glyph };

export type Generator = (ageGroup: number, random: Random) => Question;

const between = (random: Random, from: number, to: number) =>
  from + Math.floor(random() * (to - from + 1));

const pick = <T>(random: Random, list: readonly [T, ...T[]]): T =>
  list[Math.floor(random() * list.length)] ?? list[0];

function shuffle<T>(random: Random, list: readonly T[]): T[] {
  const mixed = [...list];
  for (let i = mixed.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [mixed[i], mixed[j]] = [mixed[j] as T, mixed[i] as T];
  }
  return mixed;
}

/** La correcta y dos más, todas distintas y en cualquier orden. */
function numbers(random: Random, right: number, others: number[]) {
  const wrong = shuffle(
    random,
    [...new Set(others)].filter((n) => n !== right),
  ).slice(0, 2);
  const values = shuffle(random, [right, ...wrong]);
  return {
    options: values.map((value): Shown => ({ type: 'number', value })),
    answer: values.indexOf(right),
  };
}

const countable: [Sticker, string][] = [
  ['cat', 'Cuántos gatos'],
  ['fish', 'Cuántos peces'],
  ['duck', 'Cuántos patos'],
  ['bear', 'Cuántos osos'],
  ['bee', 'Cuántas abejas'],
  ['apple', 'Cuántas manzanas'],
  ['grapes', 'Cuántas uvas'],
  ['flower', 'Cuántas flores'],
  ['star', 'Cuántas estrellas'],
  ['butterfly', 'Cuántas mariposas'],
  ['boat', 'Cuántos barcos'],
];

const trace =
  (glyphs: [Glyph, ...Glyph[]], what: string): Generator =>
  (_, random) => {
    const glyph = pick(random, glyphs);
    return {
      kind: 'trace',
      glyph,
      say: `Sigue los puntos con tu dedo para escribir ${what} ${glyph}.`,
    };
  };

export const generators = {
  count: (ageGroup, random) => {
    const count = between(random, 1, ageGroup > 0 ? 9 : 5);
    const [drawing, words] = pick(random, countable as [(typeof countable)[0]]);
    const near = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((n) => Math.abs(n - count) < 4);
    return {
      kind: 'choose',
      say: `¿${words} hay? Cuenta con tu dedo.`,
      shown: { type: 'group', drawing, count },
      ...numbers(random, count, near),
    };
  },
  add: (_, random) => {
    const first = between(random, 1, 5);
    const second = between(random, 1, 4);
    const total = first + second;
    const drawing = pick<Sticker>(random, ['apple', 'duck', 'flower', 'star']);
    return {
      kind: 'choose',
      say: `¿Cuánto es ${String(first)} más ${String(second)}?`,
      shown: { type: 'sum', drawing, first, second },
      ...numbers(random, total, [total - 1, total + 1, total + 2]),
    };
  },
  traceNumber: trace(['1', '2', '3', '4'], 'el número'),
  traceVowel: trace(['O', 'U', 'A', 'E', 'I'], 'la letra'),
} satisfies Record<string, Generator>;
export type Game = keyof typeof generators;

/** Las preguntas de una partida, sin repetir ninguna. */
export function rounds(game: Game, ageGroup: number, random: Random = Math.random): Question[] {
  const many = game.startsWith('trace') ? 3 : 4;
  const seen = new Map<string, Question>();
  for (let tries = 0; seen.size < many && tries < 60; tries++) {
    const question = generators[game](ageGroup, random);
    const key = JSON.stringify(question.kind === 'choose' ? question.shown : question.glyph);
    if (!seen.has(key)) seen.set(key, question);
  }
  return [...seen.values()];
}
