import { request } from '../http';

export interface NoticeItem {
  id: string;
  kind: 'ANNOUNCEMENT' | 'GRADE' | 'CERTIFICATE' | 'BADGE' | 'MOCK' | 'FAMILY';
  title: string;
  body: string;
  path: string;
  at: string;
  read: boolean;
}
export interface Inbox {
  unread: number;
  items: NoticeItem[];
}

export type Audience = 'ALL' | 'STUDENTS' | 'TEACHERS' | 'PARENTS' | 'COURSE';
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
}
export interface AnnouncementInput {
  title: string;
  body: string;
  audience: string | null;
  course_id: string | null;
  until: string | null;
  email: boolean;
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
  remove: (id: string) =>
    request<Data<Announcement[]>>('DELETE', `/announcements/${id}`).then(data),
};
