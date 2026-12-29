import type { ItemType } from '../courses/api';
import { request } from '../http';

export type Reason = 'AWAY' | 'BEHIND' | 'FAILING';
export type Filter = 'ALL' | 'CALL' | Reason;

export interface FollowedPerson {
  id: string;
  name: string;
  email: string | null;
  code: string | null;
  /** Null: nunca entró. */
  last_seen: string | null;
  days: number;
  reasons: Reason[];
  courses: {
    id: string;
    title: string;
    progress: number;
    final: { shown: string; passes: boolean } | null;
    reasons: Reason[];
    /** Ya se le avisó hace poco. */
    reminded?: boolean;
  }[];
}
export interface FollowUp {
  counts: Record<Filter, number>;
  limits: { days: number; progress: number };
  /** Todos los cursos que acompaña, aunque se mire uno solo. */
  titles: Record<string, string>;
  courses: { id: string; title: string; students: number; progress: number; call: number }[];
  people: FollowedPerson[];
  total: number;
  page: number;
  pages: number;
}
export interface CourseReport {
  published: boolean;
  students: number;
  items: {
    id: string;
    title: string;
    type: ItemType;
    section: string;
    required: boolean;
    done: number;
    percent: number;
    /** Solo lo ven algunas secciones: cuántos son. */
    some?: number | null;
  }[];
  /** Dónde se queda más gente. */
  drop: { id: string; lost: number } | null;
}

/** Cada alumno contra cada actividad. */
export interface CompletionGrid {
  items: { id: string; title: string; section: string; required: boolean }[];
  /** `skips`: lo que no le toca. `finished` y `required`: de lo obligatorio. */
  people: {
    id: string;
    name: string;
    done: string[];
    skips: string[];
    finished: number;
    required: number;
  }[];
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

export const reports = {
  followUp: (course: string, filter: Filter, page: number, signal: AbortSignal, student = '') =>
    request<Data<FollowUp>>(
      'GET',
      `/follow-up?${new URLSearchParams({ ...(course && { course }), ...(student && { student }), filter, page: String(page) }).toString()}`,
      { signal },
    ).then(data),
  remindAll: (course: string, filter: Filter) =>
    request<Data<{ sent: number }>>('POST', '/follow-up/remind', {
      body: { course: course || null, filter },
    }).then(data),
  people: (q: string, signal: AbortSignal) =>
    request<Data<{ id: string; name: string; detail: string | null }[]>>(
      'GET',
      `/follow-up/people?${new URLSearchParams({ q }).toString()}`,
      { signal },
    ).then(data),
  course: (id: string, signal: AbortSignal) =>
    request<Data<CourseReport>>('GET', `/courses/${id}/report`, { signal }).then(data),
  grid: (id: string, signal: AbortSignal) =>
    request<Data<CompletionGrid>>('GET', `/courses/${id}/report/grid`, { signal }).then(data),
  item: (course: string, item: string, signal: AbortSignal) =>
    request<Data<{ done: string[]; missing: string[] }>>(
      'GET',
      `/courses/${course}/report/${item}`,
      { signal },
    ).then(data),
};
