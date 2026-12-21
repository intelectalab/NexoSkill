import { request } from '../http';

export type Level = 1 | 2 | 3 | 4 | 5;
export type Status = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

export interface Topic {
  id: string;
  unit: string;
  title: string;
  concept: string;
  questions: number;
  before: string[];
  can_change: boolean;
}

export interface Bank {
  id: string;
  course_id: string | null;
  topics: Topic[];
}

export interface QuestionRow {
  id: string;
  kind: string;
  stem: string;
  topic: string;
  level: Level;
  status: Status;
  has_changes: boolean;
  /** Viene del banco general: aquí es solo una referencia. */
  brought: boolean;
  can_change: boolean;
}

export interface QuestionPage {
  data: QuestionRow[];
  meta: { total: number; page: number; pages: number };
}

/** Lo que escribe el docente. `content` depende del tipo: lo conoce su archivo en kinds/. */
export interface QuestionInput {
  kind: string;
  stem: string;
  hint: string;
  explanation: string;
  content: unknown;
}

export interface Question extends QuestionInput {
  id: string;
  bank_id: string;
  topic_id: string;
  level: Level;
  status: Status;
  version: number;
  has_changes: boolean;
  can_change: boolean;
  used_in: string[];
}

export interface TopicInput {
  unit: string;
  title: string;
  concept: string;
  before: string[];
}

/** RETRY: puede volver a intentar. Los demás cierran la pregunta y traen la respuesta. */
export type Result =
  | { state: 'RETRY'; fraction: number; feedback: string[]; hint: string; discarded: string[] }
  | {
      state: 'CORRECT' | 'PARTIAL' | 'WRONG' | 'SENT';
      fraction: number | null;
      feedback: string[];
      solution: unknown;
      explanation: string;
    };

export type Prompt = { stem: string } & Record<string, unknown>;

export interface ActivityQuestion {
  id: string;
  kind: string;
  prompt: Prompt;
  response: unknown;
  result: Result | null;
}

export interface ActivityState {
  attempt: number;
  finished: boolean;
  /** Null si falta que el docente califique una respuesta abierta. */
  percent: number | null;
  questions: ActivityQuestion[];
}

export interface Outcome {
  result: Result;
  finished: boolean;
  percent: number | null;
}

export interface Filter {
  q?: string;
  topic?: string;
  kind?: string;
  level?: string;
  status?: string;
  page?: number;
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

export const questions = {
  bank: (course: string | null, signal?: AbortSignal) =>
    request<Data<Bank>>(
      'GET',
      course === null ? '/bank' : `/courses/${course}/bank`,
      signal ? { signal } : {},
    ).then(data),
  addTopic: (bank: string, body: TopicInput) =>
    request<Data<Bank> & { topic_id: string }>('POST', `/banks/${bank}/topics`, { body }),
  updateTopic: (id: string, body: TopicInput) =>
    request<Data<Bank>>('PUT', `/topics/${id}`, { body }).then(data),
  deleteTopic: (id: string) => request<Data<Bank>>('DELETE', `/topics/${id}`).then(data),

  list: (bank: string, filter: Filter, signal?: AbortSignal) => {
    const query = new URLSearchParams(
      Object.entries(filter)
        .filter(([, value]) => value !== undefined && value !== '')
        .map(([key, value]) => [key, String(value)]),
    );
    return request<QuestionPage>(
      'GET',
      `/banks/${bank}/questions?${query.toString()}`,
      signal ? { signal } : {},
    );
  },
  get: (id: string, signal?: AbortSignal) =>
    request<Data<Question>>('GET', `/questions/${id}`, signal ? { signal } : {}).then(data),
  create: (
    bank: string,
    body: QuestionInput & { topic_id: string; level: Level; publish: boolean },
  ) => request<Data<Question>>('POST', `/banks/${bank}/questions`, { body }).then(data),
  update: (
    id: string,
    body: QuestionInput & { topic_id: string; level: Level; publish: boolean },
  ) => request<Data<Question>>('PUT', `/questions/${id}`, { body }).then(data),
  remove: (id: string) => request<undefined>('DELETE', `/questions/${id}`),
  restore: (id: string) => request<undefined>('POST', `/questions/${id}/restore`),
  makeGeneral: (id: string, topic_id: string) =>
    request<undefined>('POST', `/questions/${id}/general`, { body: { topic_id } }),
  bring: (course: string, question_ids: string[]) =>
    request<undefined>('POST', `/courses/${course}/bank/questions`, { body: { question_ids } }),
  takeOut: (course: string, id: string) =>
    request<undefined>('DELETE', `/courses/${course}/bank/questions/${id}`),

  /** La misma semilla en las dos llamadas: así hablan de las mismas opciones. */
  preview: (input: QuestionInput, seed: number, answer?: { response: unknown; try: number }) =>
    request<Data<{ kind: string; prompt: Prompt; result: Result | null }>>(
      'POST',
      '/questions/preview',
      {
        body: { ...input, seed, ...answer },
      },
    ).then(data),
};

export const activity = {
  again: (course: string, item: string) =>
    request<Data<ActivityState>>('POST', `/learn/courses/${course}/items/${item}/again`).then(data),
  answer: (course: string, item: string, question: string, key: string, response: unknown) =>
    request<Data<Outcome>>('POST', `/learn/courses/${course}/items/${item}/questions/${question}`, {
      body: { key, response },
    }).then(data),
};
