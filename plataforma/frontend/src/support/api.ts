import { request } from '../http';

export const topics = {
  COURSES: 'Cursos y actividades',
  GRADES: 'Notas',
  CERTIFICATES: 'Certificados',
  ACCOUNT: 'Mi cuenta',
  PAYMENTS: 'Pagos',
  OTHER: 'Otro',
} as const;
export type Topic = keyof typeof topics;
export type Priority = 'HIGH' | 'MEDIUM' | 'LOW';
export type Status = 'OPEN' | 'ANSWERED' | 'CLOSED';

export interface Ticket {
  id: string;
  subject: string;
  topic: Topic;
  priority: Priority;
  status: Status;
  /** Hay una respuesta sin abrir. */
  unread: boolean;
  at: string;
}
export interface Message {
  id: string;
  mine: boolean;
  author: string;
  body: string;
  at: string;
}
export type OpenTicket = Ticket & { messages: Message[] };
export type DeskTicket = Ticket & { who: string };
export type OpenDeskTicket = DeskTicket & { messages: Message[] };

export interface Page<T> {
  data: T[];
  /** Cuántas esperan respuesta, sin contar el filtro. */
  waiting: number;
  meta: { total: number; page: number; pages: number };
}

export interface ComplaintInput {
  kind: 'CLAIM' | 'GRIEVANCE';
  name: string;
  document: string;
  email: string;
  phone: string;
  address: string;
  guardian: string;
  service: string;
  amount: string;
  detail: string;
  request: string;
}
export interface Complaint extends Omit<ComplaintInput, 'phone' | 'guardian' | 'amount'> {
  id: string;
  code: string;
  phone: string | null;
  guardian: string | null;
  amount: string | null;
  at: string;
  due_on: string;
  answer: string | null;
  answered_at: string | null;
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

/** Mis consultas. */
export const support = {
  list: (signal: AbortSignal) => request<Data<Ticket[]>>('GET', '/support', { signal }).then(data),
  open: (id: string, signal: AbortSignal) =>
    request<Data<OpenTicket>>('GET', `/support/${id}`, { signal }).then(data),
  ask: (body: { subject: string; topic: Topic; body: string }) =>
    request<Data<OpenTicket>>('POST', '/support', { body }).then(data),
  add: (id: string, body: string) =>
    request<Data<OpenTicket>>('POST', `/support/${id}`, { body: { body } }).then(data),
  solved: (id: string) => request<Data<OpenTicket>>('POST', `/support/${id}/solved`).then(data),
};

/** Las que se atienden: las de la institución, o las que las instituciones le hacen a NexoSkill. */
const deskAt = (base: string) => ({
  list: (status: Status, page: number, signal: AbortSignal) =>
    request<Page<DeskTicket>>('GET', `${base}?status=${status}&page=${String(page)}`, { signal }),
  open: (id: string, signal: AbortSignal) =>
    request<Data<OpenDeskTicket>>('GET', `${base}/${id}`, { signal }).then(data),
  answer: (id: string, body: string) =>
    request<Data<OpenDeskTicket>>('POST', `${base}/${id}`, { body: { body } }).then(data),
  prioritize: (id: string, priority: Priority) =>
    request<Data<OpenDeskTicket>>('PUT', `${base}/${id}`, { body: { priority } }).then(data),
  close: (id: string) => request<Data<OpenDeskTicket>>('POST', `${base}/${id}/close`).then(data),
});
export type DeskApi = ReturnType<typeof deskAt>;
export const institutionDesk = deskAt('/support/desk');
export interface RecentTickets {
  waiting: number;
  /** Cuánto tarda la primera respuesta, en promedio. Null: todavía no se respondió ninguna. */
  minutes: number | null;
  latest: DeskTicket[];
}
export const recentTickets = (signal: AbortSignal) =>
  request<Data<RecentTickets>>('GET', '/support/desk/recent', { signal }).then(data);
export const platformDesk = deskAt('/platform/support');

const bookAt = (base: string) => ({
  list: (answered: boolean, page: number, signal: AbortSignal) =>
    request<Page<Complaint>>(
      'GET',
      `${base}?answered=${answered ? '1' : '0'}&page=${String(page)}`,
      {
        signal,
      },
    ),
  answer: (id: string, answer: string) =>
    request<Data<Complaint>>('POST', `${base}/${id}/answer`, { body: { answer } }).then(data),
});
export type BookApi = ReturnType<typeof bookAt>;
export const institutionBook = bookAt('/complaints');
export const platformBook = bookAt('/platform/complaints');

const fileAt = (path: string) => (body: ComplaintInput) =>
  request<Data<Complaint>>('POST', path, { body }).then(data);
export const fileToInstitution = fileAt('/complaints');
export const fileToPlatform = fileAt('/landing/complaints');
