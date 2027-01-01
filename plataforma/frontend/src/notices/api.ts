import { request } from '../http';

export interface NoticeItem {
  id: string;
  /** De qué es. Un tipo sin dibujo propio lleva la campana. */
  kind: string;
  title: string;
  body: string;
  path: string;
  at: string;
  read: boolean;
  severity?: 'INFO' | 'SUCCESS' | 'WARNING' | 'URGENT';
  /** Lo que se hace al tocarlo: «Continuar», «Repasar primero». */
  action?: string;
}
export interface Inbox {
  unread: number;
  /** Cuántos hay, aunque aquí llegue una parte. */
  total?: number;
  items: NoticeItem[];
}

export type Audience = 'ALL' | 'STUDENTS' | 'TEACHERS' | 'PARENTS';
export interface Announcement {
  id: string;
  title: string;
  body: string;
  audience: Audience;
  course: string | null;
  course_id: string | null;
  /** De una categoría de cursos. Nunca con curso a la vez. */
  category: string | null;
  category_id: string | null;
  author: string;
  at: string;
  until: string | null;
  /** Puede retirarlo. */
  mine: boolean;
  /** Lo que se les lee en voz alta a los niños de kinder. */
  spoken: string | null;
  /** Sale en una ventana al entrar. */
  popup: boolean;
  /** Todavía no llega su hora: solo lo ve quien puede retirarlo. */
  waits: boolean;
  /** A dónde lleva su botón, y lo que dice. */
  goes_to: string | null;
  goes_text: string | null;
  /** Cuántos confirmaron. Solo para quien puede retirarlo, y si lo pidió. */
  acks: { done: number; of: number } | null;
  /** Si quien mira ya confirmó. Null: no se le pide. */
  acked: boolean | null;
}
/** El que se pone delante al entrar. */
export interface Entering {
  id: string;
  title: string;
  body: string;
  at: string;
  /** Se le pide confirmar que lo leyó. */
  ack: boolean;
  goes_to: string | null;
  goes_text: string | null;
}
export interface Unconfirmed {
  id: string;
  name: string;
  /** Es una familia: `students` son sus hijos. */
  family: boolean;
  students: string;
}
export interface AnnouncementInput {
  title: string;
  body: string;
  audience: string | null;
  course_id: string | null;
  category_id: string | null;
  /** Cuándo sale. Null: ahora. */
  from: string | null;
  until: string | null;
  email: boolean;
  needs_ack: boolean;
  popup: boolean;
  spoken: string | null;
  goes_to: string | null;
  goes_text: string | null;
}
export interface Preferences {
  email: boolean;
  quiet: boolean;
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

export const notices = {
  inbox: (signal?: AbortSignal) =>
    request<Data<Inbox>>('GET', '/notices', signal ? { signal } : {}).then(data),
  olderNotices: (page: number) =>
    request<Data<Inbox>>('GET', `/notices?page=${String(page)}`).then(data),
  read: (id?: string) =>
    request<Data<Inbox>>('POST', '/notices/read', { body: id ? { id } : {} }).then(data),
  preferences: (signal: AbortSignal) =>
    request<Data<Preferences>>('GET', '/me/notices', { signal }).then(data),
  prefer: (body: Preferences) =>
    request<Data<Preferences>>('PUT', '/me/notices', { body }).then(data),
  /** Con un curso, solo los suyos. */
  announcements: (signal?: AbortSignal, course?: string) =>
    request<Data<Announcement[]>>(
      'GET',
      `/announcements${course ? `?course=${course}` : ''}`,
      signal ? { signal } : {},
    ).then(data),
  announcementPage: (page: number, course: string | undefined, signal?: AbortSignal) =>
    request<Data<Announcement[]> & { total?: number }>(
      'GET',
      `/announcements?${new URLSearchParams({ page: String(page), ...(course && { course }) }).toString()}`,
      signal ? { signal } : {},
    ).then((r) => ({ data: r.data, total: r.total ?? r.data.length })),
  announce: (body: AnnouncementInput) =>
    request<Data<Announcement[]>>('POST', '/announcements', { body }).then(data),
  entering: (signal: AbortSignal) =>
    request<Data<Entering[]>>('GET', '/announcements/entering', { signal }).then(data),
  close: (id: string) => request<undefined>('POST', `/announcements/${id}/close`),
  acknowledge: (id: string) =>
    request<Data<Announcement[]>>('POST', `/announcements/${id}/ack`).then(data),
  missing: (id: string, signal: AbortSignal) =>
    request<Data<Unconfirmed[]>>('GET', `/announcements/${id}/missing`, { signal }).then(data),
  remind: (id: string) =>
    request<Data<Unconfirmed[]>>('POST', `/announcements/${id}/remind`).then(data),
  remove: (id: string) =>
    request<Data<Announcement[]>>('DELETE', `/announcements/${id}`).then(data),
};
