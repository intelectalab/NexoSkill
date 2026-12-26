import type { Criterion, Mark, ShownScale } from './api';

/** Con qué niveles empieza un criterio: el docente los cambia. */
export const startingLevels = [
  { label: 'Muy bien', points: 4 },
  { label: 'Bien', points: 3 },
  { label: 'En proceso', points: 2 },
  { label: 'Por mejorar', points: 0 },
];

export const nameOfCriterion = (c: Criterion) => (typeof c === 'string' ? c : c.name);

const best = (levels: { points: number | '' }[]) =>
  Math.max(0, ...levels.map((l) => Number(l.points)));

/** Cuánto suman los niveles elegidos y de cuánto. Los criterios sueltos no suman. Null: ninguno tiene niveles. */
export function total(marks: Mark[]) {
  const rated = marks.filter((m) => m.levels.length > 0);
  if (rated.length === 0) return null;
  return {
    points: rated.reduce(
      (sum, m) => sum + (m.chosen === null ? 0 : Number(m.levels[m.chosen]?.points ?? 0)),
      0,
    ),
    max: rated.reduce((sum, m) => sum + best(m.levels), 0),
    done: rated.every((m) => m.chosen !== null),
  };
}

/** La nota que sale de la rúbrica, en la escala del curso. */
export function proposed(marks: Mark[], scale: ShownScale): string | null {
  const sum = total(marks);
  if (!sum?.done || sum.max === 0) return null;
  const percent = (100 * sum.points) / sum.max;
  if (scale.letters.length > 0)
    return scale.bands?.find((b) => percent >= Number(b.from))?.label ?? null;
  return String(Number(((percent * (scale.max ?? 0)) / 100).toFixed(scale.decimals ?? 1)));
}
