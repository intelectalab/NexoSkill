import { request } from '../http';

export interface Thread {
  id: string;
  student_id: string;
  student: string;
  /** Null: la administración de la institución. */
  with: string | null;
  at: string;
  unread: number;
}
export interface ThreadLine extends Thread {
  last: string;
  last_mine: boolean;
}
export interface OpenThread extends Thread {
  can_write: boolean;
  messages: { id: string; mine: boolean; author: string; body: string; at: string }[];
}
export interface Contact {
  student_id: string;
  student: string;
  person_id: string | null;
  person: string;
  /** Qué cursos le dicta. */
  detail: string;
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

export const messages = {
  list: (signal: AbortSignal) =>
    request<Data<ThreadLine[]>>('GET', '/messages', { signal }).then(data),
  contacts: (q: string, signal: AbortSignal) =>
    request<Data<Contact[]>>('GET', `/messages/contacts?${new URLSearchParams({ q }).toString()}`, {
      signal,
    }).then(data),
  open: (id: string, signal: AbortSignal) =>
    request<Data<OpenThread>>('GET', `/messages/${id}`, { signal }).then(data),
  start: (to: Contact, body: string) =>
    request<Data<OpenThread>>('POST', '/messages', {
      body: { student_id: to.student_id, person_id: to.person_id, body },
    }).then(data),
  reply: (id: string, body: string) =>
    request<Data<OpenThread>>('POST', `/messages/${id}`, { body: { body } }).then(data),
};
