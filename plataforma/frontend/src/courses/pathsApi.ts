import { request } from '../http';

/** Cursos en orden que propone la institución. Seguir una ruta no inscribe ni bloquea nada. */
export interface Path {
  id: string;
  name: string;
  audience: string | null;
  visible: boolean;
  followers: number;
  courses: { id: string; title: string; published: boolean }[];
}
export interface PathInput {
  name: string;
  audience: string;
  visible: boolean;
  courses: string[];
}

export interface PathStep {
  id: string;
  title: string;
  summary: string | null;
  /** Lo terminó, está dentro, lo prueba o todavía no lo lleva. */
  state: 'DONE' | 'IN' | 'TRIAL' | 'OUT';
  progress: number;
}
export interface MyPath {
  id: string;
  name: string;
  audience: string | null;
  following: boolean;
  courses: PathStep[];
}

const send = <T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) =>
  request<{ data: T }>(method, path, body === undefined ? {} : { body }).then((r) => r.data);
const read = <T>(path: string, signal: AbortSignal) =>
  request<{ data: T }>('GET', path, { signal }).then((r) => r.data);

export const paths = {
  all: (signal: AbortSignal) => read<Path[]>('/paths', signal),
  save: (id: string | null, body: PathInput) =>
    send<Path[]>(id ? 'PUT' : 'POST', id ? `/paths/${id}` : '/paths', body),
  remove: (id: string) => send<Path[]>('DELETE', `/paths/${id}`),
};

export const myPaths = {
  all: (signal: AbortSignal) => read<MyPath[]>('/learn/paths', signal),
  follow: (id: string) => send<MyPath[]>('PUT', `/learn/paths/${id}/following`),
  leave: () => send<MyPath[]>('DELETE', '/learn/paths/following'),
};

/** El que le toca: el primero que no terminó. */
export const stepNow = (path: MyPath) => path.courses.find((c) => c.state !== 'DONE') ?? null;
export const finished = (path: MyPath) => path.courses.filter((c) => c.state === 'DONE').length;
