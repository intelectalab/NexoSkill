import { request } from '../http';
import type { ActivityQuestion, Level, PieceTold, Result } from '../questions/api';

export type State = 'NONE' | 'STARTED' | 'REVIEW' | 'MASTERED';

export interface Topic {
  id: string;
  unit: string;
  title: string;
  /** Null si es del banco general. */
  course: string | null;
  /** Está en su ruta: es de un curso suyo o lo agregó. */
  mine: boolean;
  added: boolean;
  state: State;
  mastered: number;
  /** Cuántos niveles tienen preguntas. */
  total: number;
  /** El nivel que le toca. */
  next: Level;
  levels: { level: Level; state: State | 'EMPTY' }[];
  /** Cuántas preguntas tiene para practicar. */
  questions?: number;
  /** Sin empezar y con una prueba de nivel hecha: por cuál propuso empezar. */
  proposed?: Level | null;
  /** Puede rendir su prueba de nivel. */
  test?: boolean;
}

/** Un paso de la prueba de nivel de un tema. */
export interface TopicStep {
  id: string;
  topic?: string;
  total: number;
  answered: number;
  /** La que toca; null: ya respondió todas. */
  question: ActivityQuestion | null;
  /** Sin nivel: cerraron el tema mientras la rendía. */
  result?: { right: number; level?: Level } | null;
}

/** «Mi ruta» y «Practicar» muestran esto mismo. */
export interface LearningMap {
  topics: Topic[];
  current: string | null;
  errors: number;
  today: number;
  /** Semanas seguidas con cinco días de práctica, y cuántos lleva esta. */
  streak: { weeks: number; days: number };
}

export interface PracticeSession {
  id: string;
  /** Null al repasar errores: son de varios temas. */
  level: Level | null;
  topic: { id: string; title: string; unit: string; concept: string } | null;
  finished: boolean;
  /** Cada una dice de qué tema es: entre las de hoy van repasos de otros. */
  questions: (ActivityQuestion & { topic: { id: string; title: string; level: Level } })[];
  state: State | null;
  /** El siguiente nivel de ese tema con preguntas. */
  harder: Level | null;
  easier: Level | null;
  /** Al terminar: lo que domina y lo que volverá a ver. */
  summary: {
    mastered: { topic: string; level: Level }[];
    review: { topic: string; on: string }[];
  } | null;
}

export interface PracticeOutcome {
  result: Result;
  finished: boolean;
  counted: 'CLEAN' | 'HELPED' | 'WRONG' | null;
  /** Cómo quedó el nivel de esa pregunta. */
  state: State | null;
}

export interface PendingError {
  id: string;
  topic: string;
  level: Level;
  stem: string;
  times: number;
  /** Aciertos seguidos que lleva desde que la falló. */
  streak: number;
}

export interface PastPractice {
  id: string;
  /** Null si repasó errores. */
  topic_id: string | null;
  topic: string | null;
  level: Level | null;
  finished: boolean;
  at: string;
  right: number;
  total: number;
}

const get = <T>(path: string, signal?: AbortSignal) =>
  request<{ data: T }>('GET', `/practice${path}`, signal ? { signal } : {}).then((r) => r.data);
const send = <T>(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) =>
  request<{ data: T }>(method, `/practice${path}`, { body }).then((r) => r.data);

const of = (course: string | null) => (course === null ? '' : `?course=${course}`);

export const practice = {
  /** Sin curso, los temas de todos. */
  map: (course: string | null, signal?: AbortSignal) => get<LearningMap>(of(course), signal),
  add: (topic: string) => send<LearningMap>('PUT', `/topics/${topic}`),
  remove: (topic: string) => send<LearningMap>('DELETE', `/topics/${topic}`),
  start: (topic_id: string, level: Level) =>
    send<PracticeSession>('POST', '/sessions', { topic_id, level }),
  /** Empieza la prueba de nivel de un tema, o sigue la que dejó. */
  level: (topic: string) => send<TopicStep>('POST', `/topics/${topic}/level`),
  answerLevel: (id: string, question: string, key: string, response: unknown) =>
    send<TopicStep>('POST', `/level/${id}/questions/${question}`, { key, response }),
  drill: (course: string | null) => send<PracticeSession>('POST', `/errors/sessions${of(course)}`),
  open: (id: string, signal?: AbortSignal) => get<PracticeSession>(`/sessions/${id}`, signal),
  piece: (id: string, question: string, piece: string, to: string) =>
    send<PieceTold>('POST', `/sessions/${id}/questions/${question}/pieces`, { piece, to }),
  answer: (id: string, question: string, key: string, response: unknown) =>
    send<PracticeOutcome>('POST', `/sessions/${id}/questions/${question}`, { key, response }),
  history: (signal?: AbortSignal) => get<PastPractice[]>('/history', signal),
  errors: (course: string | null, signal?: AbortSignal) =>
    get<PendingError[]>(`/errors${of(course)}`, signal),
  error: (id: string, signal?: AbortSignal) => get<ActivityQuestion>(`/errors/${id}`, signal),
};
