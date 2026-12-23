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
  /** No sale en la práctica de los alumnos. */
  exam_only: boolean;
  has_changes: boolean;
  can_change: boolean;
  used_in: string[];
}

export interface QuestionToSave extends QuestionInput {
  topic_id: string;
  level: Level;
  exam_only: boolean;
  publish: boolean;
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

/** Lo que puso el docente en una respuesta abierta. */
export interface Review {
  points: number;
  max: number;
  comment: string | null;
  criteria: { id: string; text: string; points: number; met: boolean }[];
}

export type Prompt = { stem: string } & Record<string, unknown>;

export interface ActivityQuestion {
  id: string;
  kind: string;
  prompt: Prompt;
  response: unknown;
  result: Result | null;
  /** La calificación del docente, si ya la puso. */
  review?: Review | null;
  /** Solo en los juegos. */
  board?: Board;
}

/** El tablero de un juego: lo guarda el servidor. Cada jugada lleva su turno, para que una repetida no cuente dos veces. */
export type Board = { turn: number } & Record<string, unknown>;
export interface Played {
  board: Board;
  result: Result | null;
}

export interface ActivityState {
  attempt: number;
  finished: boolean;
  /** Null si falta que el docente califique una respuesta abierta. */
  percent: number | null;
  /** Las que ganó en este intento, al terminar. Se muestran en kinder. */
  stars?: number | null;
  questions: ActivityQuestion[];
}

export interface Outcome {
  result: Result;
  finished: boolean;
  percent: number | null;
  stars?: number | null;
}

export interface Filter {
  q?: string;
  topic?: string;
  kind?: string;
  level?: string;
  status?: string;
  page?: number;
}

/** Lo que venía en un archivo de Moodle, Excel o CSV. Sin guardar, dice qué pasaría. */
export interface Imported {
  saved: boolean;
  ready: { number: number; name: string; kind: string; topic: string; notes: string[] }[];
  errors: { number: number; name: string; message: string }[];
  repeated: number;
  new_topics: string[];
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
  create: (bank: string, body: QuestionToSave) =>
    request<Data<Question>>('POST', `/banks/${bank}/questions`, { body }).then(data),
  update: (id: string, body: QuestionToSave) =>
    request<Data<Question>>('PUT', `/questions/${id}`, { body }).then(data),
  publishMany: (question_ids: string[]) =>
    request<undefined>('POST', '/questions/publish', { body: { question_ids } }),
  import: (bank: string, file: File, level: string, unit: string, save: boolean) => {
    const body = new FormData();
    body.set('file', file);
    body.set('level', level);
    body.set('unit', unit);
    if (save) body.set('save', '1');
    return request<Data<Imported>>('POST', `/banks/${bank}/import`, { body }).then(data);
  },
  remove: (id: string) => request<undefined>('DELETE', `/questions/${id}`),
  restore: (id: string) => request<undefined>('POST', `/questions/${id}/restore`),
  makeGeneral: (id: string, topic_id: string) =>
    request<undefined>('POST', `/questions/${id}/general`, { body: { topic_id } }),
  bring: (course: string, question_ids: string[]) =>
    request<undefined>('POST', `/courses/${course}/bank/questions`, { body: { question_ids } }),
  takeOut: (course: string, id: string) =>
    request<undefined>('DELETE', `/courses/${course}/bank/questions/${id}`),

  /** La misma semilla en las dos llamadas: así hablan de las mismas opciones. */
  preview: (
    input: QuestionInput,
    seed: number,
    answer?: { response: unknown; try: number } | { moves: { move: object; at: number }[] },
  ) =>
    request<Data<{ kind: string; prompt: Prompt; result: Result | null; board?: Board }>>(
      'POST',
      '/questions/preview',
      {
        body: { ...input, seed, ...answer },
      },
    ).then(data),
  audio: (id: string) =>
    request<Data<{ url: string }>>('GET', `/question-audio/${id}`).then((d) => d.data.url),
};

export const activity = {
  open: (course: string, item: string) =>
    request<Data<{ content: { activity: ActivityState } }>>(
      'GET',
      `/learn/courses/${course}/items/${item}`,
    ).then((d) => d.data.content.activity),
  move: (course: string, item: string, question: string, turn: number, move: object) =>
    request<Data<Played & { finished: boolean; percent: number | null; stars?: number | null }>>(
      'POST',
      `/learn/courses/${course}/items/${item}/questions/${question}/moves`,
      { body: { turn, move } },
    ).then(data),
  record: (course: string, item: string, question: string, audio: Blob) => {
    const body = new FormData();
    body.set('file', audio, 'grabacion');
    return request<Data<{ id: string }>>(
      'POST',
      `/learn/courses/${course}/items/${item}/questions/${question}/recording`,
      { body },
    ).then((d) => d.data.id);
  },
  again: (course: string, item: string) =>
    request<Data<ActivityState>>('POST', `/learn/courses/${course}/items/${item}/again`).then(data),
  answer: (course: string, item: string, question: string, key: string, response: unknown) =>
    request<Data<Outcome>>('POST', `/learn/courses/${course}/items/${item}/questions/${question}`, {
      body: { key, response },
    }).then(data),
};
