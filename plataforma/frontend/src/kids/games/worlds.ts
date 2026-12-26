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

/**
 * Qué juego hay en cada parada, por edad: primero de 3 a 5 años y luego de 6 a 8. Agregar un juego es una línea aquí.
 * Una parada sin juego todavía no se muestra.
 */
const stops: Record<WorldId, Partial<Record<number, Game>>>[] = [
  {
    num: { 1: 'count', 3: 'traceNumber' },
    let: { 2: 'traceVowel' },
    for: {},
    ani: { 2: 'count' },
    pen: {},
  },
  { num: { 1: 'add' }, let: {}, for: {}, ani: { 5: 'add' }, pen: { 5: 'add' } },
];

export interface Stop {
  stop: number;
  game: Game;
}
export function stopsOf(ageGroup: number, world: WorldId): Stop[] {
  const found = stops[Math.min(ageGroup, stops.length - 1)]?.[world] ?? {};
  return Object.entries(found).flatMap(([stop, game]) =>
    game ? [{ stop: Number(stop), game }] : [],
  );
}
