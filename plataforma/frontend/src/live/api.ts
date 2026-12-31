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

/** Lo que se elige para abrir una partida. */
export interface Start {
  quizzes: string[];
  topics: string[];
  written?: string;
  /** La actividad del curso desde donde se juega. */
  item?: string;
  count: number;
  seconds: number;
}

/** Lo que se está escribiendo: cuántas entran y qué le falta a cada una de las otras. */
export interface Checked {
  ready: number;
  problems: { line: number | null; name: string; message: string }[];
}

/** La partida que es una actividad de un módulo. */
export interface GameItemState {
  staff: boolean;
  text: string;
  closed: boolean;
  games: { id: string; title: string; players: number; code?: string }[];
  /** Al alumno: si ya la hizo. */
  done?: boolean;
  /** Al docente: quién jugó, a quién se la marcó y a quién le falta. */
  people?: { id: string; name: string; state: 'PLAYED' | 'MARKED' | 'MISSING' }[];
}

const data = <T>(response: { data: T }) => response.data;
const of = (game: string) => `/live-games/${game}`;

export const live = {
  sources: (course: string, signal: AbortSignal) =>
    request<{ data: Sources }>('GET', `/courses/${course}/live-games`, { signal }).then(data),
  /** Con `written` entran también las que se escribieron en el momento, y quedan en el banco del curso. */
  start: (course: string, body: Start) =>
    request<{ data: { id: string } }>(
      'POST',
      `/courses/${course}/live-games${body.written === undefined ? '' : '/written'}`,
      { body },
    ).then(data),
  check: (course: string, written: string, signal: AbortSignal) =>
    request<{ data: Checked }>('POST', `/courses/${course}/live-games/written/check`, {
      body: { written },
      signal,
    }).then(data),
  item: (course: string, item: string, signal: AbortSignal) =>
    request<{ data: GameItemState }>('GET', `/courses/${course}/game/${item}`, { signal }).then(
      data,
    ),
  /** A quien faltó, su docente se la da por hecha. */
  mark: (course: string, item: string, students: string[]) =>
    request<{ data: GameItemState }>('POST', `/courses/${course}/game/${item}/done`, {
      body: { students },
    }).then(data),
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
