import { useLayoutEffect } from 'react';

import type { Level } from './palette';

export type { Level } from './palette';

let base: Level = 'SCHOOL';
let students: Level = 'SCHOOL';
/** El de cada curso ya abierto: al pasar de un elemento a otro el aspecto no parpadea. */
const seen = new Map<string, Level | null>();

const show = (level: Level) => (document.documentElement.dataset.level = level);

/** El nivel de la institución: vale en todas las páginas, salvo dentro de un curso que tenga otro. */
/** @param classic de antes: conserva la letra y los bordes con que venía su tipo */
export function applyLevel(level: Level, staff: boolean, classic = false): void {
  students = level;
  document.documentElement.toggleAttribute('data-classic', classic);
  // El personal trabaja con el aspecto de siempre, también en un kinder
  base = staff && level === 'KINDER' ? 'SCHOOL' : level;
  show(base);
}

/** Cómo la ven los alumnos, aunque quien mira sea del personal. */
export const levelOfStudents = (): Level => students;

/** Mientras se está dentro de un curso, su nivel. Null es el de la institución; undefined, que aún no se sabe. */
export function useCourseLevel(courseId: string, level: Level | null | undefined): void {
  const current = level === undefined ? (seen.get(courseId) ?? null) : level;
  useLayoutEffect(() => {
    if (level !== undefined) seen.set(courseId, level);
  }, [courseId, level]);
  useLayoutEffect(() => {
    if (current === null) return;
    show(current);
    return () => {
      show(base);
    };
  }, [current]);
}
