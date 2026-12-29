import { plainDay } from '../dates';
import type { CourseMode } from './api';
import { texts } from './texts';

const t = texts.card;

interface Facts {
  sections?: number | undefined;
  students?: number | undefined;
  hours?: number | null | undefined;
  mode?: CourseMode | null | undefined;
  starts_on?: string | null | undefined;
}

/** «5 módulos · 24 participantes · Empieza el 12 de enero». Lo que no se sabe, no se dice. */
export const factsOf = ({ sections = 0, students = 0, hours, mode, starts_on }: Facts) =>
  [
    mode === 'MOCKS' ? t.mocks : sections > 0 && t.modules(sections),
    students > 0 && texts.list.students(students),
    hours && t.hours(hours),
    starts_on
      ? t.starts(plainDay(starts_on).replace(/ de \d{4}$/, ''), starts_on)
      : mode === 'SELF' && t.self,
  ]
    .filter(Boolean)
    .join(' · ');

/** Las tarjetas, en columnas según el ancho. */
export const cardGrid = 'grid gap-5 grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))]';
