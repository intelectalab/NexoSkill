import { request } from '../http';

export interface NoticeItem {
  id: string;
  kind:
    | 'ANNOUNCEMENT'
    | 'TRAINING'
    | 'GRADE'
    | 'CERTIFICATE'
    | 'BADGE'
    | 'MOCK'
    | 'DATE'
    | 'FAMILY'
    | 'MESSAGE'
    | 'COURSE'
    | 'REMINDER'
    | 'SALE'
    | 'SUPPORT'
    | 'COMPLAINT';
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
  items: NoticeItem[];
}

export type Audience = 'ALL' | 'STUDENTS' | 'TEACHERS' | 'PARENTS';
export interface Announcement {
  id: string;
  title: string;
  body: string;
  audience: Audience;
  course: string | null;
  author: string;
  at: string;
  until: string | null;
  /** Puede retirarlo. */
  mine: boolean;
  /** Lo que se les lee en voz alta a los niños de kinder. */
  spoken: string | null;
  /** Cuántas familias confirmaron. Solo para quien puede retirarlo, y si lo pidió. */
  acks: { done: number; of: number } | null;
  /** Si esta familia ya confirmó. Null: no se le pide. */
  acked: boolean | null;
}
export interface MissingFamily {
  id: string;
  name: string;
  students: string;
}
export interface AnnouncementInput {
  title: string;
  body: string;
  audience: string | null;
  course_id: string | null;
  until: string | null;
  email: boolean;
  needs_ack: boolean;
  spoken: string | null;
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
  read: (id?: string) =>
    request<Data<Inbox>>('POST', '/notices/read', { body: id ? { id } : {} }).then(data),
  preferences: (signal: AbortSignal) =>
    request<Data<Preferences>>('GET', '/me/notices', { signal }).then(data),
  prefer: (body: Preferences) =>
    request<Data<Preferences>>('PUT', '/me/notices', { body }).then(data),
  announcements: (signal?: AbortSignal) =>
    request<Data<Announcement[]>>('GET', '/announcements', signal ? { signal } : {}).then(data),
  announce: (body: AnnouncementInput) =>
    request<Data<Announcement[]>>('POST', '/announcements', { body }).then(data),
  acknowledge: (id: string) =>
    request<Data<Announcement[]>>('POST', `/announcements/${id}/ack`).then(data),
  missing: (id: string, signal: AbortSignal) =>
    request<Data<MissingFamily[]>>('GET', `/announcements/${id}/missing`, { signal }).then(data),
  remind: (id: string) =>
    request<Data<MissingFamily[]>>('POST', `/announcements/${id}/remind`).then(data),
  remove: (id: string) =>
    request<Data<Announcement[]>>('DELETE', `/announcements/${id}`).then(data),
};
