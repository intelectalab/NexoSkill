import { request } from '../http';
import type { Prompt, Result } from '../questions/api';
import type { Level } from '../theme/palette';

export type Phase = 'LOBBY' | 'QUESTION' | 'RESULT' | 'FINISHED';

export interface Top {
  place: number;
  name: string;
  points: number;
  me: boolean;
}

export interface Question {
  id: string;
  kind: string;
  prompt: Prompt;
}

/** Lo que llega a todas las pantallas. Las horas son del servidor, en milisegundos. */
export interface Game {
  id: string;
  course_id: string;
  title: string;
  level: Level | null;
  phase: Phase;
  version: number;
  position: number;
  total: number;
  players: number;
  seconds: number;
  now: number;
  opens: number | null;
  closes: number | null;
  question: Question | null;
  /** Vacía hasta que la pregunta cierra. */
  top: Top[];
  /** Con qué escuchar el canal en vivo. Null: aquí no hay, y la pantalla pregunta sola. */
  live: { key: string; channel: string } | null;
}

export type Closed = Exclude<Result, { state: 'RETRY' }>;

export interface PlayerGame extends Game {
  /** Null: todavía no entró. */
  me: { points: number; place: number | null; answered: boolean; response: unknown } | null;
  result: (Closed & { won: number }) | null;
}

export interface HostedGame extends Game {
  code: string;
  names: string[];
  answered: number;
  solution: Closed | null;
  /** Cuántos eligieron cada opción; en verdadero o falso, «id:1» y «id:0». */
  counts: Record<string, number> | null;
}

export interface OpenGame {
  id: string;
  course_id: string;
  title: string;
  code: string;
  players: number;
}

export interface Sources {
  open: OpenGame[];
  quizzes: { id: string; title: string; questions: number; all: number }[];
  topics: { id: string; path: string; questions: number }[];
}

const data = <T>(response: { data: T }) => response.data;
const of = (game: string) => `/live-games/${game}`;

export const live = {
  sources: (course: string, signal: AbortSignal) =>
    request<{ data: Sources }>('GET', `/courses/${course}/live-games`, { signal }).then(data),
  start: (
    course: string,
    body: { quiz?: string; topic?: string; count: number; seconds: number },
  ) =>
    request<{ data: { id: string } }>('POST', `/courses/${course}/live-games`, { body }).then(data),
  host: (game: string, signal: AbortSignal) =>
    request<{ data: HostedGame }>('GET', `${of(game)}/host`, { signal }).then(data),
  /** `from`: en qué pregunta está. Tocar dos veces no salta una. */
  move: (game: string, what: 'next' | 'close' | 'finish', from: number) =>
    request<{ data: HostedGame }>('POST', `${of(game)}/${what}`, { body: { from } }).then(data),
  mine: (signal: AbortSignal) =>
    request<{ data: OpenGame[] }>('GET', '/live-games', { signal }).then(data),
  find: (code: string) =>
    request<{ data: { id: string; course_id: string } }>('POST', '/live-games/code', {
      body: { code },
    }).then(data),
  join: (game: string) =>
    request<{ data: PlayerGame }>('POST', `${of(game)}/players`, { body: {} }).then(data),
  look: (game: string, signal: AbortSignal) =>
    request<{ data: PlayerGame }>('GET', of(game), { signal }).then(data),
  answer: (game: string, question: string, response: unknown) =>
    request<undefined>('POST', `${of(game)}/answers`, { body: { question, response } }),
  permit: (game: string, socket: string) =>
    request<{ data: { auth: string } }>(
      'GET',
      `${of(game)}/channel?socket_id=${encodeURIComponent(socket)}`,
    ).then(({ data: { auth } }) => auth),
};

export const pathOf = (course: string, game: string) => `/cursos/${course}/en-vivo/${game}`;
export const screenOf = (course: string, game: string) => `${pathOf(course, game)}/pantalla`;
