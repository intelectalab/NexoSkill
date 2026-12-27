import type { Game } from './generators';

/** Los cinco mundos. Cada uno tiene su color en index.css: `kid-num`, `kid-let`… */
export const worlds = {
  num: 'Números',
  let: 'Letras',
  for: 'Formas y colores',
  ani: 'Animales',
  pen: 'Pensar',
} as const;
export type WorldId = keyof typeof worlds;
export const isWorld = (id: string): id is WorldId => id in worlds;
export const worldIds = Object.keys(worlds) as WorldId[];

/** Qué juego hay en cada una de las cinco paradas, por edad: de 3 a 5 años, de 6 a 8 y de 9 a 11. Un juego se cambia aquí. */
const stops: Record<WorldId, [Game, Game, Game, Game, Game]>[] = [
  {
    num: ['count', 'touch', 'traceNumber', 'popNumber', 'size'],
    let: ['startsWith', 'traceVowel', 'startsWith', 'popLetter', 'pairs'],
    for: ['sortColors', 'shape', 'shadows', 'pattern', 'pairs'],
    ani: ['shadows', 'count', 'whereLives', 'pairs', 'oddOne'],
    pen: ['pattern', 'oddOne', 'shadows', 'size', 'pairs'],
  },
  {
    num: ['add', 'takeAway', 'popSum', 'orderNumbers', 'clock'],
    let: ['syllables', 'missing', 'syllables', 'startsWith', 'missing'],
    for: ['patternOfThree', 'shapeAndColor', 'sortColors', 'shadows', 'morePairs'],
    ani: ['flies', 'oddOne', 'morePairs', 'missing', 'add'],
    pen: ['patternOfThree', 'orderNumbers', 'oddOne', 'morePairs', 'add'],
  },
  {
    num: ['fraction', 'equation', 'proportion', 'fraction', 'equation'],
    let: ['reading', 'english', 'reading', 'english', 'reading'],
    for: ['fraction', 'sequence', 'morePairs', 'fraction', 'sequence'],
    ani: ['science', 'english', 'science', 'morePairs', 'science'],
    pen: ['sequence', 'equation', 'proportion', 'sequence', 'proportion'],
  },
];

export interface Stop {
  stop: number;
  game: Game;
}
export const stopsOf = (ageGroup: number, world: WorldId): Stop[] =>
  (stops[Math.min(ageGroup, stops.length - 1)]?.[world] ?? []).map((game, i) => ({
    stop: i + 1,
    game,
  }));
