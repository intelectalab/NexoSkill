import type { Offered } from '../billing/api';
import type { Prompt } from '../questions/api';
import { request } from '../http';
import { listed } from '../ui/listed';

/** Cómo le fue a un grupo. Con menos de cinco personas, sin porcentajes: se sabría de quién son. */
export interface Figures {
  people: number;
  answers: number;
  percent: number | null;
  hardest: { topic: string; percent: number } | null;
}
export interface GuestLink {
  id: string;
  course_id: string;
  course: string | null;
  open: boolean;
  max_guests: number;
  guests: number;
  closes_at: string;
  created_at: string;
  url: string | null;
  /** Cuándo se eliminan los apodos y las respuestas. */
  forgets_on: string;
  forgotten: boolean;
  summary: (Figures & { guests: number }) | null;
}
export interface OpenGuestLink extends GuestLink {
  qr: string | null;
  people: { id: string; nickname: string; last_seen_at: string | null }[];
}
export interface Start {
  questions: boolean;
  /** Créditos de IA que recibe al traer las primeras. */
  credits: number | null;
  published: boolean;
  shared: boolean;
  answers: number;
  enough: boolean;
  least: number;
  presented: boolean;
}
export interface Summary {
  teacher: string;
  course: string;
  activities: number;
  figures: Figures;
  samples: { kind: string; prompt: Prompt }[];
}
export interface Presentation {
  id: string;
  institution: string;
  message: string | null;
  course: string;
  open: boolean;
  revoked: boolean;
  url: string | null;
  expires_at: string;
  opened_at: string | null;
  asked_at: string | null;
}
export interface Presentations {
  courses: { id: string; title: string; answers: number }[];
  least: number;
  days: number;
  sent: Presentation[];
  /** Cuántas hay, aunque aquí lleguen las últimas. */
  total?: number;
}
export interface Seen extends Summary {
  institution: string;
  message: string | null;
  plans: Offered[];
  asked: boolean;
}
export type TransferStatus = 'ASKED' | 'ACCEPTED' | 'REJECTED' | 'DONE' | 'FAILED';
export interface Transfer {
  id: string;
  from: string;
  to: string;
  teacher: string;
  status: TransferStatus;
  items: { type: 'COURSE' | 'BANK'; id: string | null; title: string }[];
  report: { title: string; done: boolean; note: string | null; left: string[] }[] | null;
  created_at: string;
}
export interface Transfers {
  institutions: { id: string; name: string }[];
  courses: { id: string; title: string }[];
  /** Cuántas preguntas hay en su banco general. */
  bank: number;
  sent: Transfer[];
}

interface Data<T> {
  data: T;
}
const data = <T>(r: Data<T>) => r.data;
const get = <T>(path: string, signal: AbortSignal) =>
  request<Data<T>>('GET', path, { signal }).then(data);
const send = <T>(method: 'POST' | 'DELETE', path: string, body?: unknown) =>
  request<Data<T>>(method, path, { body }).then(data);

/** La puerta del invitado. */
export const guest = {
  look: (link: string) =>
    send<{ course: string; teacher: string; nickname: string | null }>(
      'POST',
      '/session/guest/look',
      { link },
    ),
  enter: (link: string, nickname: string) =>
    send<{ course_id: string }>('POST', '/session/guest', { link, nickname }),
  code: (link: string, code: string) =>
    send<{ course_id: string }>('POST', '/session/guest/code', { link, code }),
  /** En el mismo equipo, sin escribir nada. */
  back: () => send<{ course_id: string }>('POST', '/session/guest/back'),
};
export const guestLinks = {
  of: (course: string, signal: AbortSignal) =>
    request<Data<GuestLink[]> & { total?: number }>('GET', `/guest-links?course=${course}`, {
      signal,
    }).then(listed),
  show: (id: string, signal: AbortSignal) => get<OpenGuestLink>(`/guest-links/${id}`, signal),
  open: (body: { course_id: string; max_guests: string; closes_on: string }) =>
    send<OpenGuestLink>('POST', '/guest-links', body),
  close: (id: string) => send<OpenGuestLink>('POST', `/guest-links/${id}/close`),
  code: (id: string, person: string) =>
    send<{ code: string; hours: number }>('POST', `/guest-links/${id}/guests/${person}/code`),
};
export const teacher = {
  start: (signal: AbortSignal) => get<Start>('/teacher/start', signal),
  presentations: (signal: AbortSignal) => get<Presentations>('/presentations', signal),
  preview: (course: string) =>
    request<Data<Summary>>('GET', `/presentations/preview/${course}`).then(data),
  present: (body: { course_id: string; institution: string; message: string }) =>
    send<Presentation>('POST', '/presentations', body),
  withdraw: (id: string) => send<Presentation[]>('DELETE', `/presentations/${id}`),
  transfers: (signal: AbortSignal) => get<Transfers>('/transfers', signal),
  carry: (body: { to: string; courses: string[]; bank: boolean; declares: boolean }) =>
    send<Transfers>('POST', '/transfers', body),
  /** Desde su institución: la dirección de su cuenta personal, si tiene una. */
  personal: (signal: AbortSignal) => get<{ url: string | null }>('/transfers/personal', signal),
};
export const received = {
  list: (signal: AbortSignal) => get<Transfer[]>('/transfers/received', signal),
  decide: (id: string, accept: boolean) =>
    send<Transfer[]>('POST', `/transfers/${id}/decision`, { accept }),
};
export const presentation = {
  look: (link: string) => send<Seen>('POST', '/presentation/look', { link }),
  answer: (body: {
    link: string;
    wants: 'DEMO' | 'TRIAL';
    name: string;
    email: string;
    phone: string;
    message: string;
    consent: boolean;
  }) => request<undefined>('POST', '/presentation/answer', { body }),
};
