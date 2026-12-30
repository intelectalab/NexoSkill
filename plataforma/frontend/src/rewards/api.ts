import { request } from '../http';
import type { ActivityQuestion, Level, Result } from '../questions/api';

export const drawings = [
  'medal',
  'star',
  'trophy',
  'rocket',
  'book',
  'brain',
  'flame',
  'crown',
  'leaf',
  'heart',
  'puzzle',
  'target',
  'flask',
  'globe',
  'music',
  'pencil',
] as const;
export type Drawing = (typeof drawings)[number];
/** Cómo se ve una insignia. */
export interface Look {
  name: string;
  drawing: Drawing;
  /** Del 1 al 5. */
  color: number;
}

export type Rule = 'FORUM' | 'LEVELS' | 'GRADE' | 'TASKS' | 'COURSES';

interface ChallengeInfo {
  id: string;
  title: string;
  description: string;
  level: Level;
  topics: string[];
  questions: number;
  goal: number;
  minutes: number | null;
  points: number;
  badge: Look & { id: string };
}
export interface MyChallenge extends ChallengeInfo {
  state: 'NEW' | 'OPEN' | 'TRIED' | 'WON';
  won: boolean;
  best: number | null;
  /** Falso si ya no se puede jugar: lo ocultaron después de que lo ganó. */
  playable: boolean;
}
export interface MyBadge extends Look {
  id: string;
  description: string;
  rule: Rule;
  goal: number;
  course: string | null;
  value: number;
  earned_at: string | null;
}
export interface MyRewards {
  points: number;
  challenges: MyChallenge[];
  badges: MyBadge[];
}

/** Los días que cuenta y las filas alrededor de la persona. `place` null: no se le dice. */
export interface RankingTable {
  days: number;
  rows: { place: number | null; name: string; points: number; me: boolean }[];
}

export interface Attempt {
  id: string;
  finished: boolean;
  reason: 'SUBMITTED' | 'TIME' | null;
  right: number;
  total: number;
  percent: number | null;
  seconds_left: number | null;
  /** Al terminar, solo las que respondió. */
  questions: ActivityQuestion[];
  won: boolean;
  /** Ganó el premio recién. */
  prize: boolean;
  challenge: {
    id: string;
    title: string;
    goal: number;
    points: number;
    playable: boolean;
    badge: Look;
  };
}

export interface Topic {
  id: string;
  unit: string;
  title: string;
  path?: string;
  course: string | null;
  /** Cuántas preguntas tiene por nivel. */
  counts: Partial<Record<Level, number>>;
}
export interface Challenge extends ChallengeInfo {
  topic_ids: string[];
  status: 'DRAFT' | 'PUBLISHED';
  enough: boolean;
  mine: boolean;
  won: number;
}
export interface Badge extends Look {
  id: string;
  description: string;
  rule: Rule;
  goal: number;
  course_id: string | null;
  course: string | null;
  active: boolean;
  mine: boolean;
  won: number;
}
export interface Managed {
  admin: boolean;
  courses: Record<string, string>;
  topics: Topic[];
  /** Preguntas que no entran en un reto porque no tienen nivel. */
  without_level?: number;
  challenges: Challenge[];
  badges: Badge[];
}
export interface ChallengeInput {
  title: string;
  description: string;
  topic_ids: string[];
  level: number;
  questions: number | null;
  goal: number | null;
  minutes: number | null;
  points: number | null;
  badge: Look;
}
export interface BadgeInput extends Look {
  description: string;
  rule: Rule;
  goal: number | null;
  course_id: string | null;
  active: boolean;
}

const get = <T>(path: string, signal?: AbortSignal) =>
  request<{ data: T }>('GET', path, signal ? { signal } : {}).then((r) => r.data);
const send = <T>(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) =>
  request<{ data: T }>(method, path, { body }).then((r) => r.data);

export const rewards = {
  mine: (course: string | null, signal?: AbortSignal) =>
    get<MyRewards>(course === null ? '/rewards' : `/rewards?course=${course}`, signal),
  ranking: (course: string, signal?: AbortSignal) =>
    get<RankingTable | null>(`/rewards/ranking?course=${course}`, signal),
  start: (challenge: string) => send<Attempt>('POST', `/challenges/${challenge}/attempts`),
  attempt: (id: string, signal?: AbortSignal) => get<Attempt>(`/challenge-attempts/${id}`, signal),
  answer: (id: string, question: string, key: string, response: unknown) =>
    send<{ result: Result; finished: boolean; prize: boolean }>(
      'POST',
      `/challenge-attempts/${id}/questions/${question}`,
      { key, response },
    ),
  finish: (id: string) => send<Attempt>('POST', `/challenge-attempts/${id}/finish`),

  manage: (signal?: AbortSignal) => get<Managed>('/rewards/manage', signal),
  saveChallenge: (id: string | null, body: ChallengeInput) =>
    id === null
      ? send<Managed>('POST', '/challenges', body)
      : send<Managed>('PUT', `/challenges/${id}`, body),
  publish: (id: string, on: boolean) => send<Managed>('POST', `/challenges/${id}/publish`, { on }),
  removeChallenge: (id: string) => send<Managed>('DELETE', `/challenges/${id}`),
  saveBadge: (id: string | null, body: BadgeInput) =>
    id === null
      ? send<Managed>('POST', '/badges', body)
      : send<Managed>('PUT', `/badges/${id}`, body),
  removeBadge: (id: string) => send<Managed>('DELETE', `/badges/${id}`),
};
