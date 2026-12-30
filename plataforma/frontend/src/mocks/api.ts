import type { QuizAttempt } from '../grades/api';
import { request } from '../http';
import type { Level, Prompt } from '../questions/api';

export type AnswersWhen = 'END' | 'CLOSE' | 'NEVER';
export type AreaLevel = 'ANY' | 'BASIC' | 'MIDDLE' | 'HIGH';

/* Para el alumno */
export type MockState = 'RUNNING' | 'OPEN' | 'SOON' | 'CLOSED' | 'USED' | 'GONE';
export interface MockInfo {
  id: string;
  course_id: string;
  title: string;
  instructions: string;
  minutes: number;
  penalty: number;
  pass: number | null;
  opens_at: string | null;
  closes_at: string | null;
  areas: { name: string; questions: number }[];
  questions: number;
  max: number;
  state: MockState;
  /** El intento a medias. */
  open: string | null;
  /** Null: los que quiera. */
  attempts_max: number | null;
  attempts_left: number | null;
}
export interface MyMock extends MockInfo {
  course: string | null;
  /** Los que ya entregó. Sin puntaje: todavía se corrige. */
  attempts: {
    id: string;
    number: number;
    points: number | null;
    max: number | null;
    finished_at: string;
  }[];
}
export interface AreaResult {
  name: string;
  right: number;
  wrong: number;
  blank: number;
  /** Con aciertos parciales: suman su parte y no restan. */
  partial: number;
  total: number;
  points: number;
  max: number;
}
export interface MockAttempt {
  attempt: QuizAttempt;
  /** Su curso tiene la pestaña Practicar. */
  practice?: boolean;
  mock: MockInfo;
  result: {
    points: number;
    max: number;
    minutes: number;
    passed: boolean | null;
    areas: AreaResult[];
    rank: { place: number; of: number } | null;
  } | null;
}

/* Para quien los arma */
export interface Topic {
  id: string;
  unit: string;
  title: string;
  path?: string;
  course_id: string | null;
  course: string | null;
  counts: Partial<Record<Level, number>>;
}
export interface PickedQuestion {
  id: string;
  kind: string;
  stem: string;
}
export interface Area {
  name: string;
  topics: string[];
  level: AreaLevel;
  count: number | '';
  points: number | '';
  /** Con alguna, no se eligen al azar. */
  questions: PickedQuestion[];
}
export interface MockDraft {
  title: string;
  instructions: string;
  course_id: string;
  penalty: number | '';
  pass: number | '' | null;
  minutes: number | '';
  /** Null: los que quieran. */
  attempts: number | null;
  opens_at: string | null;
  closes_at: string | null;
  answers: AnswersWhen;
  show_rank: boolean;
  areas: Area[];
}
export interface Mock extends MockDraft {
  id: string;
  status: 'DRAFT' | 'PUBLISHED';
  mine: boolean;
  /** Cuántos alumnos lo empezaron. */
  taken: number;
}
export interface Managed {
  topics: Topic[];
  mocks: Mock[];
}
export interface Results {
  id: string;
  title: string;
  pass: number | null;
  max: number;
  areas: string[];
  students: {
    id: string;
    place: number;
    name: string;
    points: number;
    minutes: number;
    finished_at: string;
    areas: { right: number; total: number }[];
  }[];
  hardest: { stem: string; wrong: number; seen: number } | null;
}
export interface SampleQuestion {
  id: string;
  area: string;
  kind: string;
  prompt: Prompt;
}

const get = <T>(path: string, signal?: AbortSignal) =>
  request<{ data: T }>('GET', path, signal ? { signal } : {}).then((r) => r.data);
const send = <T>(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) =>
  request<{ data: T }>(method, path, { body }).then((r) => r.data);
const orNull = (value: number | '' | null) => (value === '' ? null : value);

export const mocks = {
  /** Sin curso, los de todos. */
  mine: (course: string | null, signal?: AbortSignal) =>
    get<{ mocks: MyMock[] }>(course === null ? '/mocks' : `/mocks?course=${course}`, signal).then(
      (d) => d.mocks,
    ),
  start: (id: string) => send<{ id: string }>('POST', `/mocks/${id}/attempts`),
  attempt: (id: string, signal?: AbortSignal) => get<MockAttempt>(`/mock-attempts/${id}`, signal),

  manage: (course: string, signal?: AbortSignal) =>
    get<Managed>(`/mocks/manage?course=${course}`, signal),
  save: (id: string | null, draft: MockDraft, publish: boolean) => {
    const body = {
      title: draft.title,
      instructions: draft.instructions,
      course_id: draft.course_id,
      penalty: orNull(draft.penalty),
      pass: orNull(draft.pass),
      minutes: orNull(draft.minutes),
      attempts: draft.attempts,
      opens_at: draft.opens_at,
      closes_at: draft.closes_at,
      answers: draft.answers,
      show_rank: draft.show_rank,
      publish,
      areas: draft.areas.map((a) => ({
        name: a.name,
        topics: a.topics,
        level: a.level,
        count: a.questions.length > 0 ? a.questions.length : orNull(a.count),
        points: orNull(a.points),
        questions: a.questions.map((q) => q.id),
      })),
    };
    return id === null
      ? send<Managed>('POST', '/mocks', body)
      : send<Managed>('PUT', `/mocks/${id}`, body);
  },
  publish: (id: string, on: boolean) => send<Managed>('POST', `/mocks/${id}/publish`, { on }),
  duplicate: (id: string) => send<Managed>('POST', `/mocks/${id}/duplicate`),
  remove: (id: string) => send<Managed>('DELETE', `/mocks/${id}`),
  sample: (id: string, signal?: AbortSignal) =>
    get<SampleQuestion[]>(`/mocks/${id}/sample`, signal),
  results: (id: string, signal?: AbortSignal) => get<Results>(`/mocks/${id}/results`, signal),
};
