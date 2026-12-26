import type { CourseMode, Difficulty, Draft, SetupInput } from '../api';

/** Lo que se está escribiendo. Los números van como texto hasta que se guardan. */
export interface Values {
  title: string;
  summary: string;
  category: string;
  difficulty: Difficulty | '';
  goals: string;
  level: NonNullable<Draft['level']> | '';
  drawing: string | null;
  world: number | null;
  mode: CourseMode;
  has_practice: boolean;
  has_mocks: boolean;
  hours: string;
  modules: string;
  sequential: boolean;
  openings: Record<string, string | null>;
  starts_on: string;
  ends_on: string;
  enroll_from: string;
  enroll_until: string;
  access_days: string;
  after_end: 'DAYS' | 'ALWAYS' | 'CLOSED';
  after_days: string;
  seats: string;
  enroll_key: string;
}

export const valuesOf = (c: Draft): Values => ({
  title: c.title,
  summary: c.summary ?? '',
  category: c.category ?? '',
  difficulty: c.difficulty ?? '',
  goals: c.goals ?? '',
  level: c.level ?? '',
  drawing: c.drawing ?? null,
  world: c.world ?? null,
  mode: c.mode ?? 'GUIDED',
  has_practice: c.has_practice ?? true,
  has_mocks: c.has_mocks ?? true,
  hours: String(c.hours ?? ''),
  modules: String(c.sections.length),
  sequential: c.sequential,
  openings: Object.fromEntries(
    c.sections.filter((s) => s.opens_at).map((s) => [s.id, s.opens_at ?? null]),
  ),
  starts_on: c.starts_on ?? '',
  ends_on: c.ends_on ?? '',
  enroll_from: c.enroll_from ?? '',
  enroll_until: c.enroll_until ?? '',
  access_days: String(c.access_days ?? ''),
  after_end: c.after_end ?? 'DAYS',
  after_days: String(c.after_days ?? 90),
  seats: String(c.seats ?? ''),
  enroll_key: c.enroll_key ?? '',
});

const numbers = ['hours', 'access_days', 'after_days', 'seats', 'modules'];

/** Lo que cambió, como lo espera el servidor: lo vacío viaja como nada. */
export const toInput = (change: Partial<Values>): SetupInput =>
  Object.fromEntries(
    Object.entries(change).map(([name, value]) => [
      name,
      name === 'title'
        ? value
        : value === ''
          ? null
          : numbers.includes(name)
            ? Number(value)
            : value,
    ]),
  );

/** Lo que recibe cada paso. */
export interface StepProps {
  course: Draft;
  v: Values;
  set: (change: Partial<Values>) => void;
  fields: Record<string, string>;
  onSaved: (next: Draft) => void;
}
