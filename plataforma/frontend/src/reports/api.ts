import type { Area } from '../courses/areas';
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
  /** Todos los del curso. `students`: los que se miran. */
  enrolled: number;
  students: number;
  groups: Group[];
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

/** De quiénes: una sección, o los datos propios de la institución (id del dato → lo elegido). Vacío: todos. */
export interface Whose {
  group: string;
  own: Record<string, string>;
}
export const EVERYONE: Whose = { group: '', own: {} };
export const isEveryone = ({ group, own }: Whose) =>
  group === '' && !Object.values(own).some(Boolean);
/** Y en qué fechas. */
export interface Scope extends Whose {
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
  /** En cuántos días lo termina el alumno del medio. Null: nadie todavía. */
  days: number | null;
  /** Null: el curso no califica nada. */
  grades: GradesSummary | null;
  groups: (Group & {
    students: number;
    progress: number;
    certified: number;
    days: number | null;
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
  days: number | null;
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

/** Solo lo que se eligió. */
const query = (values: object) => {
  const { own = {}, ...plain } = values as { own?: Whose['own'] };
  const chosen = [
    ...Object.entries(plain),
    ...Object.entries(own).map(([id, v]) => [`own[${id}]`, v]),
  ].filter(([, v]) => v !== '') as [string, string][];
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
  grades: (id: string, scope: Whose | Scope, days: number, signal: AbortSignal) =>
    request<Data<GradesReport>>(
      'GET',
      `/courses/${id}/report/grades${query({ ...scope, days: String(days) })}`,
      { signal },
    ).then(data),
  courses: (scope: { from: string; to: string }, signal: AbortSignal) =>
    request<
      Data<{
        courses: ComparedCourse[];
        teachers: Record<string, string>;
        categories: string[];
        /** Las de la institución, con la que contiene a cada una. */
        areas?: Area[];
      }>
    >('GET', `/reports/courses${query(scope)}`, { signal }).then(data),
  followUp: (
    course: string,
    filter: Filter,
    page: number,
    signal: AbortSignal,
    student = '',
    whose: Whose = EVERYONE,
  ) =>
    request<Data<FollowUp>>(
      'GET',
      `/follow-up${query({ course, student, filter, page: String(page), ...whose })}`,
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
  course: (id: string, whose: Whose, signal: AbortSignal) =>
    request<Data<CourseReport>>('GET', `/courses/${id}/report${query(whose)}`, {
      signal,
    }).then(data),
  grid: (id: string, whose: Whose, signal: AbortSignal) =>
    request<Data<CompletionGrid>>('GET', `/courses/${id}/report/grid${query(whose)}`, {
      signal,
    }).then(data),
  item: (course: string, item: string, whose: Whose, signal: AbortSignal) =>
    request<Data<{ done: string[]; missing: string[] }>>(
      'GET',
      `/courses/${course}/report/${item}${query(whose)}`,
      { signal },
    ).then(data),
};
