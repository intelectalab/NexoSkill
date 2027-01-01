import { request } from '../http';
import { listed } from '../ui/listed';

export interface Moodle {
  id: string;
  name: string;
  address: string;
  open: boolean;
  activities: number;
  last_used_at: string | null;
}
export interface SentScore {
  id: string;
  person: string;
  activity: string | null;
  /** STOPPED: se dejó de intentar. */
  state: 'DONE' | 'REVIEW' | 'WAITING' | 'STOPPED';
  grade: number | null;
  at: string | null;
  problem: string | null;
}
export interface Options {
  moodle: string;
  courses: { id: string; title: string; items: { id: string; type: string; title: string }[] }[];
}

export interface PluginSite {
  id: string;
  address: string;
  open: boolean;
  moodle: string | null;
  last_used_at: string | null;
}
export interface Plugins {
  /** Este servidor ofrece el plugin. */
  offered: boolean;
  /** La nuestra, para pegarla en Moodle. */
  address: string;
  sites: PluginSite[];
}

const send = <T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown) =>
  request<{ data: T }>(method, path, body === undefined ? {} : { body }).then(({ data }) => data);

export const plugin = {
  all: (signal: AbortSignal) =>
    request<{ data: Plugins }>('GET', '/moodle/plugins', { signal }).then(({ data }) => data),
  key: (address: string) => send<{ key: string }>('POST', '/moodle/plugins', { address }),
  open: (id: string, open: boolean) => send<Plugins>('PUT', `/moodle/plugins/${id}`, { open }),
};

export const moodle = {
  all: (signal: AbortSignal) =>
    request<{ data: Moodle[] }>('GET', '/moodle', { signal }).then(({ data }) => data),
  link: () => send<{ url: string; hours: number }>('POST', '/moodle/link'),
  change: (id: string, what: { name?: string; open?: boolean }) =>
    send<Moodle[]>('PUT', `/moodle/${id}`, what),
  scores: (id: string, signal: AbortSignal) =>
    request<{ data: SentScore[]; total?: number }>('GET', `/moodle/${id}/scores`, { signal }).then(
      listed,
    ),
  again: (id: string) => send<{ count: number }>('POST', `/moodle/${id}/scores`),
  /** El código con que llegó un alumno. */
  enter: (code: string) => send<{ path: string }>('POST', '/session/moodle', { code }),
  options: (code: string) => send<Options>('POST', '/moodle-choice/look', { code }),
  choose: (code: string, course: string, item: string) =>
    request<undefined>('POST', '/moodle-choice', {
      body: { code, course_id: course, item_id: item },
    }),
};
