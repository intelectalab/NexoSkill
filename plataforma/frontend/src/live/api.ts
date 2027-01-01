import { request } from '../http';
import type { Prompt, Result } from '../questions/api';
import type { Style } from '../questions/styles';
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
  /** Con cuál se ve en todas las pantallas. */
  style: Style;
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

/** Una pregunta escrita en el formulario. */
export interface Card {
  kind: 'single' | 'multi' | 'tf';
  stem: string;
  options: { text: string; right: boolean }[];
  /** Solo en verdadero o falso. */
  value: boolean | null;
}

/** De dónde salen las preguntas, mientras se elige. */
export interface Picks {
  quizzes: string[];
  topics: string[];
  count: number;
  /** Las escribe ahí mismo. */
  here: boolean;
  cards: Card[];
  text: string;
}

/** Lo mismo, como viaja. */
export interface Added {
  quizzes: string[];
  topics: string[];
  count: number;
  written?: string;
  cards?: Card[];
}

/** Lo que se elige para abrir una partida. */
export interface Start extends Added {
  /** La actividad del curso desde donde se juega. */
  item?: string;
  seconds: number;
  style: Style;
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
  /** Al docente: quién jugó, a quién se la marcó y a quién le falta. En la programada, también cómo le fue. */
  people?: {
    id: string;
    name: string;
    state: 'PLAYED' | 'MARKED' | 'MISSING' | 'PLAYING' | 'LEFT';
    points?: number;
    hits?: number;
    total?: number;
  }[];
  mode?: 'CLASS' | 'SCHEDULED';
  /** Lo que sigue, solo en la programada. */
  seconds?: number;
  total?: number;
  closes_at?: string | null;
  /** Cuántos terminaron, y los primeros. */
  players?: number;
  top?: Top[];
  /** Al alumno: por dónde va, en qué puesto quedó y, cuando nadie más puede jugar, las correctas. */
  run?: Run | null;
  place?: number | null;
  review?: Reviewed[] | null;
}

/** La partida programada de un alumno. Nunca trae la correcta: otros todavía no juegan. */
export interface Run {
  phase: 'QUESTION' | 'RESULT' | 'FINISHED';
  position: number;
  total: number;
  seconds: number;
  now: number;
  opens: number | null;
  closes: number | null;
  question: Question | null;
  points: number;
  hits: number;
  /** Cuántas acertó seguidas hasta ahora. */
  streak: number;
  /** Null: no llegó a responder. */
  result: { state: 'CORRECT' | 'PARTIAL' | 'WRONG'; won: number } | null;
}
export interface Reviewed extends Question {
  answered: boolean;
  result: Closed;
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
      `/courses/${course}/live-games${body.written === undefined && body.cards === undefined ? '' : '/written'}`,
      { body },
    ).then(data),
  check: (course: string, body: Pick<Added, 'written' | 'cards'>, signal: AbortSignal) =>
    request<{ data: Checked }>('POST', `/courses/${course}/live-games/written/check`, {
      body,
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
  /** La programada: empieza, o vuelve a donde iba. */
  play: (course: string, item: string) =>
    request<{ data: Run }>('POST', `/courses/${course}/game/${item}/run`, { body: {} }).then(data),
  reply: (course: string, item: string, question: string, response: unknown) =>
    request<{ data: Run }>('POST', `/courses/${course}/game/${item}/run/answers`, {
      body: { question, response },
    }).then(data),
  /** `from`: en qué pregunta está. Tocar dos veces no salta una. */
  onward: (course: string, item: string, from: number) =>
    request<{ data: Run }>('POST', `/courses/${course}/game/${item}/run/next`, {
      body: { from },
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
