import { request } from '../http';
import type { Reason } from '../reports/api';

export interface PanelData {
  /** Alumnos distintos en los cursos publicados que dicta. */
  students: number;
  courses: {
    id: string;
    title: string;
    students: number;
    progress: number;
    /** Cuántos ya tienen nota final, y cuántos de ellos aprueban. */
    graded: number;
    passing: number;
  }[];
  risk: number;
  help: {
    id: string;
    name: string;
    course: { id: string; title: string };
    reasons: Reason[];
    /** Días sin entrar. Null: nunca entró. */
    days: number | null;
    reminded: boolean;
  }[];
  /** Las que escribió. */
  questions: number;
}
/** Lunes es 1. El tramo 0 va de 7 a 8:59 y cada uno dura dos horas; el -1 es la noche. */
export interface Visit {
  weekday: number;
  slot: number;
  visits: number;
}
/** Un periodo contra el anterior. Cada punto junta uno o más días, desde `from`. */
export interface Trend {
  now: number;
  before: number;
  series: { from: string; now: number; before: number }[];
}
export interface InstitutionData {
  enrollments: Trend;
  /** Cuántos alumnos entraron en el periodo, de cuántos. */
  active: { now: number; all: number };
  ungraded: { answers: number; tasks: number };
  /** Con invitación enviada y sin haber entrado nunca. */
  invited: number;
  teachers: { id: string; name: string; courses: number; last_seen: string | null }[];
}
export type BlockId =
  | 'pending'
  | 'courses'
  | 'soon'
  | 'help'
  | 'visits'
  | 'news'
  | 'shortcuts'
  | 'income'
  | 'enrollments'
  | 'products'
  | 'subscribers'
  | 'methods'
  | 'tickets'
  | 'teachers'
  | 'activity'
  | 'plan'
  // Solo en un jardín
  | 'rooms'
  | 'support';
export interface Block {
  id: BlockId;
  on: boolean;
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

export const panel = {
  get: (signal: AbortSignal) => request<Data<PanelData>>('GET', '/panel', { signal }).then(data),
  visits: (days: number, signal: AbortSignal) =>
    request<Data<Visit[]>>('GET', `/panel/visits?days=${String(days)}`, { signal }).then(data),
  institution: (days: number, signal: AbortSignal) =>
    request<Data<InstitutionData>>('GET', `/panel/institution?days=${String(days)}`, {
      signal,
    }).then(data),
  layout: (signal: AbortSignal) =>
    request<Data<Block[] | null>>('GET', '/panel/layout', { signal }).then(data),
  /** Null: vuelve al orden de siempre. */
  arrange: (blocks: Block[] | null) =>
    request<Data<Block[] | null>>('PUT', '/panel/layout', { body: { blocks } }).then(data),
  remind: (student: string, course: string) =>
    request<undefined>('POST', `/follow-up/${student}/remind`, { body: { course_id: course } }),
};
