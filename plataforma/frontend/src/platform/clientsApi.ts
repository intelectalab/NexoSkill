import type { Contact, NoteKind } from '../leads/api';
import type { ContactDraft } from '../leads/Parts';
import { request } from '../http';
import type { Trend } from '../panel/api';
import type { Status } from '../support/api';
import type { Client } from './plansApi';

export type Reason = 'LATE' | 'SUSPENDED' | 'LOW_USE' | 'TRIAL_ENDS' | 'QUIET' | 'TICKETS';
export type Health = 'GOOD' | 'WATCH' | 'RISK';

/** Algo que se prometió hacer. */
export interface Task {
  id: string;
  title: string;
  /** AAAA-MM-DD */
  on: string;
  time: string | null;
  done: boolean;
}
export interface KeptClient extends Client {
  created_at: string;
  level: string | null;
  owner_id: string | null;
  owner: string | null;
  tags: string[];
  /** Cuántos alumnos entraron en los últimos 30 días. */
  seen: number;
  /** Cuándo se habló por última vez con él. */
  talked_at: string | null;
  /** Consultas sin cerrar. */
  tickets: number;
  next: Task | null;
  health: Health;
  reasons: Reason[];
}
export interface ClientNote {
  id: string;
  kind: NoteKind;
  body: string;
  author: string;
  at: string;
}
export interface ClientCard extends KeptClient {
  url: string;
  people: { id: string; name: string }[];
  /** Quienes administran el aula. */
  administrators: { name: string; email: string }[];
  contacts: Contact[];
  tasks: Task[];
  /** Null: no atiende Soporte. */
  support: { id: string; code: string; subject: string; status: Status; at: string }[] | null;
  notes: ClientNote[];
}
export type TeamTask = Task & {
  whose: 'CLIENT' | 'LEAD';
  of: { id: string; name: string };
};

export interface Dashboard {
  clients: {
    active: number;
    trials: number;
    students: number;
    near: number;
    late: number;
    plans: { name: string; count: number }[];
    top: { id: string; name: string; used: number; limit: number | null }[];
  } | null;
  money: { monthly: number; overdue: number; paid: Trend } | null;
  sales: {
    open: number;
    amount: number;
    late: number;
    stages: { name: string; count: number }[];
  } | null;
  support: { open: number; waiting: number } | null;
}
export interface TeamAction {
  id: string;
  action: string;
  at: string;
  by: string;
  institution: string;
  plan: string | null;
  amount: number | null;
  count: number | null;
  reason: string | null;
  /** El margen de alumnos, antes y después. */
  from: number | null;
  to: number | null;
}

const get =
  <T>(path: string) =>
  (signal: AbortSignal) =>
    request<{ data: T }>('GET', `/platform${path}`, { signal }).then(({ data }) => data);
const card = (method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) =>
  request<{ data: ClientCard }>(method, `/platform/crm/clients/${path}`, { body }).then(
    ({ data }) => data,
  );
const put = (id: string, part: 'tasks' | 'contacts', row: string | null, body: unknown) =>
  row ? card('PUT', `${id}/${part}/${row}`, body) : card('POST', `${id}/${part}`, body);

export const clientsApi = {
  dashboard: (days: number) => get<Dashboard>(`/dashboard?days=${String(days)}`),
  all: get<KeptClient[]>('/crm/clients'),
  tasks: get<TeamTask[]>('/crm/tasks'),
  open: (id: string) => get<ClientCard>(`/crm/clients/${id}`),
  save: (id: string, body: { owner_id: string | null; tags: string[] }) => card('PUT', id, body),
  note: (id: string, body: { kind: NoteKind; body: string }) => card('POST', `${id}/notes`, body),
  mail: (id: string, body: { to: string; subject: string; body: string }) =>
    card('POST', `${id}/mail`, body),
  task: (
    id: string,
    row: string | null,
    body: { title?: string; due_on?: string; due_time?: string | null; done?: boolean },
  ) => put(id, 'tasks', row, body),
  contact: (id: string, row: string | null, body: ContactDraft) => put(id, 'contacts', row, body),
  drop: (id: string, part: 'tasks' | 'contacts', row: string) =>
    card('DELETE', `${id}/${part}/${row}`),
  audit: (q: string, page: number, signal: AbortSignal) =>
    request<{ data: TeamAction[]; meta: { total: number; page: number; pages: number } }>(
      'GET',
      `/platform/team/audit?${new URLSearchParams({ q, page: String(page) }).toString()}`,
      { signal },
    ),
};
