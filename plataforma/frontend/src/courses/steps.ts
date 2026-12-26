import type { LearnCourse, LearnItem } from './api';

type Section = LearnCourse['sections'][number];

/** Lo que se abre aparte. Las etiquetas se leen en la página del curso. */
const steps = (section: Section): LearnItem[] => section.items.filter((i) => i.type !== 'LABEL');

export interface Place {
  section: Section;
  /** Los pasos de la sección, y en cuál está: desde 1. */
  steps: LearnItem[];
  at: number;
  previous: LearnItem | null;
  next: LearnItem | null;
  /** Cuando lo que sigue empieza otra sección. */
  nextSection: Section | null;
  /** Lo que falta en esta sección, sin contar lo opcional. */
  pending: LearnItem[];
}

export function placeOf(course: LearnCourse, itemId: string): Place | null {
  const all = course.sections.flatMap((section) =>
    steps(section).map((item) => ({ section, item })),
  );
  const at = all.findIndex(({ item }) => item.id === itemId);
  const here = all[at];
  if (!here) return null;
  const next = all[at + 1];
  const inside = steps(here.section);
  return {
    section: here.section,
    steps: inside,
    at: inside.indexOf(here.item) + 1,
    previous: all[at - 1]?.item ?? null,
    next: next?.item ?? null,
    nextSection: next && next.section !== here.section ? next.section : null,
    pending: inside.filter((i) => i.required && !i.done),
  };
}

/** Por dónde seguir: lo primero que falta y ya se abre. */
export const resumeAt = (course: LearnCourse): LearnItem | null =>
  course.sections
    .flatMap(steps)
    // El certificado llega solo, al cumplir lo demás
    .find((i) => !i.done && !i.lock && i.type !== 'CERTIFICATE') ?? null;

export const started = (course: LearnCourse) =>
  course.sections.flatMap(steps).some((item) => item.done);

export const countOf = (section: Section) => {
  const all = steps(section);
  return { done: all.filter((i) => i.done).length, total: all.length };
};
