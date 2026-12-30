import type { ItemType } from '../courses/api';
import { request } from '../http';
import type { Trend, Visit } from '../panel/api';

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

/** Qué parte se mira: una sección de alumnos y unas fechas. Vacío: todo. */
export interface Scope {
  group: string;
  from: string;
  to: string;
}
type Group = { id: string; name: string };
export interface AskedQuestion {
  id: string;
  /** Los cuestionarios y actividades donde salió. */
  items: string[];
  kind: string;
  stem: string;
  topic: string;
  answers: number;
  wrong: number;
  /** Porcentaje de acierto. */
  right: number;
  /** Cuánto distingue a quien sabe. Null: hay pocas respuestas. */
  tells: number | null;
  chosen: { text: string; percent: number } | null;
}
export interface QuestionsReport {
  students: number;
  groups: Group[];
  questions: AskedQuestion[];
  items: {
    id: string;
    title: string;
    people: number;
    attempts: number;
    minutes: number | null;
    average: number | null;
  }[];
  topics: { topic: string; questions: number; right: number }[];
}
export interface GradesSummary {
  graded: number;
  passing: number;
  mean: string | null;
  median: string | null;
  /** Con cuánto se aprueba. */
  pass: string;
  /** `passing`: cuántos de ese tramo aprueban. */
  bands: { from: string; to: string; passing: number; count: number }[];
}
export interface GradesReport {
  students: number;
  progress: number;
  certified: number;
  /** Null: el curso no califica nada. */
  grades: GradesSummary | null;
  groups: (Group & {
    students: number;
    progress: number;
    certified: number;
    mean: string | null;
    graded: number;
    passing: number;
  })[];
  finished: Trend;
  visits: Visit[];
}
export interface ComparedCourse {
  id: string;
  title: string;
  category: string | null;
  teachers: string[];
  students: number;
  progress: number | null;
  finished: number;
  mean: string | null;
  graded: number;
  passing: number;
  certified: number;
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

/** Solo lo que se eligió. */
const query = (values: object) => {
  const chosen = Object.entries(values).filter(([, v]) => v !== '') as [string, string][];
  return chosen.length === 0 ? '' : `?${new URLSearchParams(chosen).toString()}`;
};

export const reports = {
  questions: (id: string, scope: Scope, signal: AbortSignal) =>
    request<Data<QuestionsReport>>('GET', `/courses/${id}/report/questions${query(scope)}`, {
      signal,
    }).then(data),
  answered: (id: string, question: string, scope: Scope, signal: AbortSignal) =>
    request<Data<Record<'wrong' | 'right', Group[]>>>(
      'GET',
      `/courses/${id}/report/questions/${question}${query(scope)}`,
      { signal },
    ).then(data),
  grades: (id: string, group: string, days: number, signal: AbortSignal) =>
    request<Data<GradesReport>>(
      'GET',
      `/courses/${id}/report/grades${query({ group, days: String(days) })}`,
      { signal },
    ).then(data),
  courses: (scope: { from: string; to: string }, signal: AbortSignal) =>
    request<
      Data<{ courses: ComparedCourse[]; teachers: Record<string, string>; categories: string[] }>
    >('GET', `/reports/courses${query(scope)}`, { signal }).then(data),
  followUp: (
    course: string,
    filter: Filter,
    page: number,
    signal: AbortSignal,
    student = '',
    own: Record<string, string> = {},
  ) =>
    request<Data<FollowUp>>(
      'GET',
      `/follow-up?${new URLSearchParams({
        ...(course && { course }),
        ...(student && { student }),
        filter,
        page: String(page),
        ...Object.fromEntries(
          Object.entries(own)
            .filter(([, v]) => v)
            .map(([id, v]) => [`own[${id}]`, v]),
        ),
      }).toString()}`,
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
