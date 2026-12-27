import { type Sticker, stickers } from './art';
import { english, readings, science } from './facts';
import type { Color, Shape } from './shapes';
import { colors, shapes } from './shapes';
import type { Glyph } from './traces';

/** Un número al azar entre 0 y 1. En las pruebas se fija. */
export type Random = () => number;

/** Lo que se dibuja, en la pregunta o en una respuesta. */
export type Shown =
  /** Un número, una letra, una sílaba o una hora, en grande. */
  | { type: 'text'; value: string }
  | { type: 'picture'; drawing: Sticker; size?: number }
  /** Dibujos iguales. Los de `gone` se ven apagados: ya no están. */
  | { type: 'group'; drawing: Sticker; count: number; gone?: number; small?: boolean }
  | { type: 'sum'; drawing: Sticker; first: number; second: number }
  | { type: 'shape'; shape: Shape; color: Color }
  /** Una fila que sigue un orden y termina en un hueco. */
  | { type: 'row'; drawings: Sticker[] }
  | { type: 'clock'; hour: number }
  /** Palabras: una lectura o una respuesta escrita. */
  | { type: 'phrase'; value: string }
  /** Una tira cortada en partes iguales, con algunas pintadas. */
  | { type: 'fraction'; parts: number; taken: number }
  /** Números en orden que terminan en un hueco. */
  | { type: 'numbers'; values: number[] }
  /** Una palabra con su dibujo y una letra escondida. */
  | { type: 'word'; drawing: Sticker; word: string; hidden: number };

export type Basket = { name: string } & ({ color: Color } | { place: 'water' | 'land' } | object);

export type Question = { say: string } & (
  | {
      kind: 'choose';
      shown: Shown | null;
      options: Shown[];
      answer: number;
      /** Lo que se cuenta al acertar. */
      after?: string;
    }
  /** Poner cada cosa en su canasta. */
  | { kind: 'sort'; baskets: Basket[]; things: { shown: Shown; basket: number }[] }
  /** Llevar cada dibujo a su sombra. */
  | { kind: 'shadow'; drawings: Sticker[]; shadows: Sticker[] }
  | { kind: 'pairs'; cards: Sticker[] }
  /** Tocar en orden: `place` dice en qué lugar va cada uno. */
  | { kind: 'order'; things: { shown: Shown; place: number }[] }
  | { kind: 'pop'; bubbles: { text: string; right: boolean }[] }
  /** Armar una palabra con sus sílabas. */
  | { kind: 'build'; drawing: Sticker; syllables: string[]; pieces: string[] }
  /** Escribir con el dedo. */
  | { kind: 'trace'; glyph: Glyph }
);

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
const some = <T>(random: Random, list: readonly T[], many: number) =>
  shuffle(random, list).slice(0, many);

/** La correcta primero; se mezclan y se anota dónde quedó. */
function choices(random: Random, right: Shown, wrong: Shown[]) {
  const options = shuffle(random, [right, ...wrong]);
  return { kind: 'choose' as const, options, answer: options.indexOf(right) };
}
const text = (value: string | number): Shown => ({ type: 'text', value: String(value) });
const phrase = (value: string): Shown => ({ type: 'phrase', value });
const picture = (drawing: Sticker): Shown => ({ type: 'picture', drawing });

/** La correcta y dos números más, todos distintos. */
const numbers = (random: Random, right: number, others: number[]) =>
  choices(
    random,
    text(right),
    some(
      random,
      [...new Set(others)].filter((n) => n !== right),
      2,
    ).map(text),
  );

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
const vowels: [string, Sticker][] = [
  ['A', 'bee'],
  ['E', 'star'],
  ['O', 'bear'],
  ['U', 'grapes'],
  ['A', 'tree'],
  ['I', 'igloo'],
];
const letters: [string, Sticker][] = [
  ...vowels,
  ['B', 'boat'],
  ['C', 'house'],
  ['F', 'flower'],
  ['G', 'cat'],
  ['L', 'moon'],
  ['M', 'apple'],
  ['P', 'fish'],
  ['S', 'sun'],
];
const words: [Sticker, ...string[]][] = [
  ['cat', 'ga', 'to'],
  ['house', 'ca', 'sa'],
  ['moon', 'lu', 'na'],
  ['grapes', 'u', 'va'],
  ['boat', 'bar', 'co'],
  ['duck', 'pa', 'to'],
  ['bear', 'o', 'so'],
  ['llama', 'lla', 'ma'],
  ['bee', 'a', 'be', 'ja'],
  ['apple', 'man', 'za', 'na'],
];
const groups: { of: Sticker[]; after: string }[] = [
  { of: ['cat', 'fish', 'duck', 'bear', 'bee'], after: 'Los demás son animales.' },
  { of: ['apple', 'grapes', 'banana'], after: 'Los demás son frutas.' },
  { of: ['sun', 'moon', 'star'], after: 'Los demás están en el cielo.' },
];
const shapeNames = Object.keys(shapes) as [Shape, ...Shape[]];
const colorNames = Object.keys(colors) as [Color, ...Color[]];
const the = (shape: Shape) => `${shape === 'star' ? 'la' : 'el'} ${shapes[shape].name}`;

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

/** Tres burbujas que van y tres que no. */
const bubbles = (random: Random, right: string[], wrong: string[]) =>
  shuffle(random, [
    ...right.map((t) => ({ text: t, right: true })),
    ...wrong.map((t) => ({ text: t, right: false })),
  ]);

const pairs =
  (many: number): Generator =>
  (_, random) => {
    const chosen = some(random, Object.keys(stickers) as Sticker[], many);
    return {
      kind: 'pairs',
      say: 'Encuentra las parejas iguales.',
      cards: shuffle(random, [...chosen, ...chosen]),
    };
  };

const pattern =
  (three: boolean): Generator =>
  (_, random) => {
    const pool: Sticker[] = ['apple', 'banana', 'flower', 'star', 'fish', 'cat'];
    const [a, b, c] = some(random, three ? [...pool, 'grapes' as const] : pool, 3) as [
      Sticker,
      Sticker,
      Sticker,
    ];
    const row = three
      ? pick(random, [
          [a, b, b, a, b, b],
          [a, b, c, a, b, c],
          [a, a, b, a, a, b],
        ])
      : [a, b, a, b, a, b];
    const next = row[5] ?? a;
    return {
      say: 'Mira el orden. ¿Qué sigue?',
      shown: { type: 'row', drawings: row.slice(0, 5) },
      ...choices(
        random,
        picture(next),
        (three ? [a, b, c] : [a, b]).filter((d) => d !== next).map(picture),
      ),
    };
  };

/** Los 33 juegos. Cada uno inventa una pregunta; la mecánica con que se juega sale de su `kind`. */
export const generators = {
  count: (ageGroup, random) => {
    const count = between(random, 1, ageGroup > 0 ? 9 : 5);
    const [drawing, much] = pick(random, countable as [(typeof countable)[0]]);
    const near = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((n) => Math.abs(n - count) < 4);
    return {
      say: `¿${much} hay? Cuenta con tu dedo.`,
      shown: { type: 'group', drawing, count },
      ...numbers(random, count, near),
    };
  },
  touch: (_, random) => {
    const count = between(random, 1, 5);
    const drawing = pick<Sticker>(random, ['fish', 'duck', 'flower', 'apple']);
    const group = (n: number): Shown => ({ type: 'group', drawing, count: n, small: true });
    const others = [1, 2, 3, 4, 5].filter((n) => n !== count);
    return {
      say: `Toca donde hay ${String(count)}.`,
      shown: text(count),
      ...choices(random, group(count), some(random, others, 2).map(group)),
    };
  },
  add: (_, random) => {
    const first = between(random, 1, 5);
    const second = between(random, 1, 4);
    const total = first + second;
    const drawing = pick<Sticker>(random, ['apple', 'duck', 'flower', 'star']);
    return {
      say: `¿Cuánto es ${String(first)} más ${String(second)}?`,
      shown: { type: 'sum', drawing, first, second },
      ...numbers(random, total, [total - 1, total + 1, total + 2]),
    };
  },
  takeAway: (_, random) => {
    const count = between(random, 3, 8);
    const gone = between(random, 1, count - 1);
    const left = count - gone;
    return {
      say: `Había ${String(count)}. Se comieron ${String(gone)}. ¿Cuántas quedan?`,
      shown: {
        type: 'group',
        drawing: pick<Sticker>(random, ['apple', 'grapes']),
        count,
        gone,
      },
      ...numbers(random, left, [left - 1, left + 1, left + 2]),
    };
  },
  clock: (_, random) => {
    const hour = between(random, 1, 12);
    const others = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter((h) => h !== hour);
    const at = (h: number) => text(`${String(h)}:00`);
    return {
      say: '¿Qué hora es?',
      shown: { type: 'clock', hour },
      ...choices(random, at(hour), some(random, others, 2).map(at)),
    };
  },
  traceNumber: trace(['1', '2', '3', '4'], 'el número'),
  traceVowel: trace(['O', 'U', 'A', 'E', 'I'], 'la letra'),
  popNumber: (_, random) => {
    const n = between(random, 1, 5);
    const others = [1, 2, 3, 4, 5].filter((x) => x !== n);
    return {
      kind: 'pop',
      say: `Revienta las burbujas con el número ${String(n)}.`,
      bubbles: bubbles(
        random,
        Array<string>(3).fill(String(n)),
        some(random, others, 3).map(String),
      ),
    };
  },
  popLetter: (_, random) => {
    const all = ['A', 'E', 'I', 'O', 'U'] as [string, ...string[]];
    const letter = pick(random, all);
    const others = all.filter((x) => x !== letter);
    return {
      kind: 'pop',
      say: `Revienta las burbujas con la letra ${letter}.`,
      bubbles: bubbles(random, Array<string>(3).fill(letter), some(random, others, 3)),
    };
  },
  popSum: (_, random) => {
    const n = between(random, 5, 10);
    const sum = (total: number) => {
      const first = between(random, 1, total - 1);
      return `${String(first)}+${String(total - first)}`;
    };
    return {
      kind: 'pop',
      say: `Revienta las burbujas que suman ${String(n)}.`,
      bubbles: bubbles(random, [sum(n), sum(n), sum(n)], [sum(n - 1), sum(n + 1), sum(n - 2)]),
    };
  },
  size: (_, random) => {
    const drawing = pick<Sticker>(random, ['bear', 'tree', 'house', 'cat', 'star']);
    return {
      kind: 'order',
      say: 'Toca del más pequeño al más grande.',
      things: shuffle(
        random,
        [46, 76, 108, 144].map((size, place) => ({
          shown: { type: 'picture' as const, drawing, size },
          place,
        })),
      ),
    };
  },
  orderNumbers: (_, random) => {
    const all = Array.from({ length: 30 }, (_n, i) => i + 1);
    const chosen = some(random, all, 5).sort((x, y) => x - y);
    return {
      kind: 'order',
      say: 'Toca los números del menor al mayor.',
      things: shuffle(
        random,
        chosen.map((n, place) => ({ shown: text(n), place })),
      ),
    };
  },
  startsWith: (ageGroup, random) => {
    const [letter, drawing] = pick(
      random,
      (ageGroup > 0 ? letters : vowels) as [[string, Sticker]],
    );
    const others = letters.filter(([other]) => other !== letter).map(([, d]) => d);
    return {
      say: `¿Qué empieza con la letra ${letter}? ${letter} de…`,
      shown: text(letter),
      after: `${letter} de ${stickers[drawing]}.`,
      ...choices(random, picture(drawing), some(random, others, 2).map(picture)),
    };
  },
  syllables: (_, random) => {
    const [drawing, ...syllables] = pick(random, words as [(typeof words)[0]]);
    return {
      kind: 'build',
      say: `Forma la palabra ${stickers[drawing]}.`,
      drawing,
      syllables,
      pieces: shuffle(random, [...syllables, pick(random, ['me', 'pi', 'do', 'ri'])]),
    };
  },
  missing: (_, random) => {
    const drawing = pick<Sticker>(random, [
      'cat',
      'house',
      'moon',
      'duck',
      'boat',
      'flower',
      'grapes',
      'bear',
    ]);
    const word = stickers[drawing];
    const hidden = between(random, 0, word.length - 1);
    const letter = word.charAt(hidden);
    const others = [...'aeioubcdglmpst'].filter((l) => l !== letter);
    return {
      say: `Esta palabra es ${word}. ¿Qué letra falta?`,
      shown: { type: 'word', drawing, word, hidden },
      ...choices(
        random,
        text(letter.toUpperCase()),
        some(random, others, 2).map((l) => text(l.toUpperCase())),
      ),
    };
  },
  shape: (_, random) => {
    const shape = pick(random, shapeNames);
    const painted = (s: Shape): Shown => ({
      type: 'shape',
      shape: s,
      color: pick(random, colorNames),
    });
    const others = shapeNames.filter((s) => s !== shape);
    return {
      say: `Toca ${the(shape)}.`,
      shown: null,
      ...choices(random, painted(shape), some(random, others, 2).map(painted)),
    };
  },
  shapeAndColor: (_, random) => {
    const [shape, otherShape] = some(random, shapeNames, 2) as [Shape, Shape];
    const [color, otherColor] = some(random, colorNames, 2) as [Color, Color];
    const painted = (s: Shape, c: Color): Shown => ({ type: 'shape', shape: s, color: c });
    return {
      say: `Toca ${the(shape)} de color ${colors[color].name}.`,
      shown: null,
      ...choices(random, painted(shape, color), [
        painted(shape, otherColor),
        painted(otherShape, color),
        painted(otherShape, otherColor),
      ]),
    };
  },
  sortColors: (ageGroup, random) => {
    const chosen = some(random, colorNames, ageGroup > 0 ? 3 : 2);
    return {
      kind: 'sort',
      say: 'Pon cada figura en la canasta de su color.',
      baskets: chosen.map((color) => ({ name: colors[color].name, color })),
      things: shuffle(
        random,
        chosen.flatMap((color, basket) =>
          Array.from({ length: ageGroup > 0 ? 2 : 3 }, () => ({
            shown: { type: 'shape' as const, shape: pick(random, shapeNames), color },
            basket,
          })),
        ),
      ),
    };
  },
  shadows: (ageGroup, random) => {
    const drawings = some<Sticker>(
      random,
      ['cat', 'fish', 'duck', 'bear', 'house', 'boat', 'tree', 'star', 'butterfly', 'llama'],
      ageGroup > 0 ? 4 : 3,
    );
    return {
      kind: 'shadow',
      say: 'Toca un dibujo y luego toca su sombra.',
      drawings,
      shadows: shuffle(random, drawings),
    };
  },
  pattern: pattern(false),
  patternOfThree: pattern(true),
  pairs: pairs(3),
  morePairs: pairs(6),
  whereLives: (_, random) => ({
    kind: 'sort',
    say: '¿Dónde vive? Lleva cada animal a su lugar.',
    baskets: [
      { name: 'agua', place: 'water' },
      { name: 'tierra', place: 'land' },
    ],
    things: shuffle(
      random,
      (
        [
          ['fish', 0],
          ['cat', 1],
          ['llama', 1],
          ['fish', 0],
          ['bear', 1],
        ] as [Sticker, number][]
      ).map(([drawing, basket]) => ({ shown: picture(drawing), basket })),
    ),
  }),
  flies: (_, random) => ({
    kind: 'sort',
    say: '¿Quién vuela y quién no?',
    baskets: [{ name: 'Vuela' }, { name: 'No vuela' }],
    things: shuffle(
      random,
      (
        [
          ['bee', 0],
          ['butterfly', 0],
          ['duck', 0],
          ['cat', 1],
          ['fish', 1],
          ['llama', 1],
        ] as [Sticker, number][]
      ).map(([drawing, basket]) => ({ shown: picture(drawing), basket })),
    ),
  }),
  oddOne: (_, random) => {
    const [most, other] = some(random, groups, 2) as [(typeof groups)[0], (typeof groups)[0]];
    return {
      say: 'Uno no es del grupo. ¿Cuál es?',
      shown: null,
      after: most.after,
      ...choices(
        random,
        picture(pick(random, other.of as [Sticker])),
        some(random, most.of, 3).map(picture),
      ),
    };
  },
  // De 9 a 11 años
  fraction: (_, random) => {
    const parts = between(random, 2, 8);
    const taken = between(random, 1, parts - 1);
    // 2/4 y 1/2 son la misma cantidad: no pueden ser dos respuestas distintas
    const others = [
      [parts - taken, parts],
      [taken, parts + 1],
      [taken, parts + 2],
      [parts, taken],
      [taken + 1, parts + 2],
    ].filter(([up = 0, down = 1]) => up * parts !== taken * down);
    return {
      say: '¿Qué parte de la tira está pintada?',
      shown: { type: 'fraction', parts, taken },
      after: `Son ${String(parts)} partes iguales y ${String(taken)} ${taken === 1 ? 'pintada' : 'pintadas'}.`,
      ...choices(
        random,
        text(`${String(taken)}/${String(parts)}`),
        some(random, others, 2).map(([up, down]) => text(`${String(up)}/${String(down)}`)),
      ),
    };
  },
  equation: (_, random) => {
    const x = between(random, 2, 12);
    const n = between(random, 2, 9);
    const [shown, after] = pick(random, [
      [`x + ${String(n)} = ${String(x + n)}`, `${String(x)} más ${String(n)} es ${String(x + n)}.`],
      [`x − ${String(n)} = ${String(x)}`, `${String(x + n)} menos ${String(n)} es ${String(x)}.`],
      [`${String(n)} · x = ${String(n * x)}`, `${String(n)} por ${String(x)} es ${String(n * x)}.`],
    ]);
    const right = shown.includes('−') ? x + n : x;
    return {
      say: '¿Cuánto vale la letra x?',
      shown: text(shown),
      after,
      ...numbers(random, right, [right - 1, right + 1, right + 2, right + n]),
    };
  },
  proportion: (_, random) => {
    if (random() < 0.5) {
      const percent = pick(random, [10, 20, 25, 50]);
      const whole = between(random, 1, 10) * 20;
      const right = (whole * percent) / 100;
      return {
        say: `¿Cuánto es el ${String(percent)} por ciento de ${String(whole)}?`,
        shown: text(`${String(percent)} % de ${String(whole)}`),
        ...numbers(random, right, [right + 5, right * 2, right + 10, whole - right]),
      };
    }
    const each = between(random, 2, 6);
    const few = between(random, 2, 4);
    const more = few + between(random, 1, 5);
    const right = each * more;
    return {
      say: `Si ${String(few)} cuestan ${String(few * each)} soles, ¿cuánto cuestan ${String(more)}?`,
      shown: text(`${String(few)} → ${String(few * each)}`),
      after: `Cada uno cuesta ${String(each)} soles.`,
      ...numbers(random, right, [right - each, right + each, right + 1, few * each + more]),
    };
  },
  sequence: (_, random) => {
    const first = between(random, 1, 9);
    const step = between(random, 2, 9);
    const doubles = random() < 0.3;
    const values = Array.from({ length: 5 }, (_n, i) =>
      doubles ? first * 2 ** i : first + step * i,
    );
    const [right = 0, before = 0] = [values[4], values[3]];
    return {
      say: 'Mira los números. ¿Cuál sigue?',
      shown: { type: 'numbers', values: values.slice(0, 4) },
      after: doubles
        ? 'Cada número es el doble del anterior.'
        : `Van de ${String(step)} en ${String(step)}.`,
      ...numbers(random, right, [right + 1, right - 1, right + 2, before + 1]),
    };
  },
  reading: (_, random) => {
    const { text: read, ask, right, wrong } = pick(random, readings as [(typeof readings)[0]]);
    return {
      say: ask,
      shown: phrase(read),
      ...choices(random, phrase(right), wrong.map(phrase)),
    };
  },
  english: (_, random) => {
    const known = Object.entries(english) as [Sticker, string][];
    const [[drawing, name], ...others] = some(random, known, 3) as [
      [Sticker, string],
      ...[Sticker, string][],
    ];
    return {
      say: `¿Cómo se dice ${stickers[drawing]} en inglés?`,
      shown: picture(drawing),
      ...choices(
        random,
        phrase(name),
        others.map(([, word]) => phrase(word)),
      ),
    };
  },
  science: (_, random) => {
    const { ask, right, wrong, after } = pick(random, science as [(typeof science)[0]]);
    return {
      say: ask,
      shown: null,
      after,
      ...choices(random, phrase(right), wrong.map(phrase)),
    };
  },
} satisfies Record<string, Generator>;
export type Game = keyof typeof generators;

/** Cómo se llama cada juego para quien enseña y para la familia. */
export const gameNames: Record<Game, string> = {
  count: 'Contar',
  touch: 'Tocar la cantidad',
  add: 'Sumar',
  takeAway: 'Restar',
  clock: 'La hora',
  traceNumber: 'Trazar números',
  traceVowel: 'Trazar vocales',
  popNumber: 'Burbujas con número',
  popLetter: 'Burbujas con vocal',
  popSum: 'Burbujas que suman',
  size: 'Del pequeño al grande',
  orderNumbers: 'Números en orden',
  startsWith: 'Con qué letra empieza',
  syllables: 'Armar la palabra',
  missing: 'La letra que falta',
  shape: 'Reconocer la figura',
  shapeAndColor: 'Figura y color',
  sortColors: 'Canastas de color',
  shadows: 'Sombras',
  pattern: 'Seguir el orden',
  patternOfThree: 'Orden con tres',
  pairs: 'Parejas',
  morePairs: 'Parejas, más cartas',
  whereLives: 'Dónde vive',
  flies: 'Quién vuela',
  oddOne: 'El intruso',
  fraction: 'Fracciones',
  equation: 'Ecuaciones',
  proportion: 'Proporciones',
  sequence: 'Sucesiones',
  reading: 'Lectura',
  english: 'Inglés',
  science: 'Ciencia',
};

/** Cuántas preguntas trae una partida. Las que llevan más toques son menos. */
const many: Partial<Record<Game, number>> = {
  pairs: 1,
  morePairs: 1,
  whereLives: 1,
  flies: 1,
  sortColors: 2,
  shadows: 2,
  syllables: 2,
  size: 3,
  orderNumbers: 3,
  popNumber: 3,
  popLetter: 3,
  popSum: 3,
  traceNumber: 3,
  traceVowel: 3,
};
const USUAL = 4;

/** Qué hace distinta a una pregunta: lo que se pide y lo que se ve, sin importar el orden de las piezas. */
function essence(q: Question): string {
  switch (q.kind) {
    case 'choose':
      return JSON.stringify([q.say, q.shown, q.shown === null ? q.options[q.answer] : null]);
    case 'order':
      return JSON.stringify([...q.things].sort((a, b) => a.place - b.place));
    case 'shadow':
      return JSON.stringify([...q.drawings].sort());
    case 'sort':
      return JSON.stringify(q.baskets.map((b) => b.name).sort());
    default:
      return q.kind === 'pairs' ? '' : q.say;
  }
}

/** Las preguntas de una partida, sin repetir ninguna. */
export function rounds(game: Game, ageGroup: number, random: Random = Math.random): Question[] {
  const seen = new Map<string, Question>();
  for (let tries = 0; seen.size < (many[game] ?? USUAL) && tries < 60; tries++) {
    const question = generators[game](ageGroup, random);
    const key = essence(question);
    if (!seen.has(key)) seen.set(key, question);
  }
  return [...seen.values()];
}
