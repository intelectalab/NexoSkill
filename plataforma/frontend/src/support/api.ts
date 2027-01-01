import { request } from '../http';
import { listed } from '../ui/listed';

export const topics = {
  COURSES: 'Cursos y actividades',
  GRADES: 'Notas',
  CERTIFICATES: 'Certificados',
  ACCOUNT: 'Mi cuenta',
  PAYMENTS: 'Pagos',
  OTHER: 'Otro',
} as const;
export type Topic = keyof typeof topics;
export type Priority = 'URGENT' | 'HIGH' | 'MEDIUM' | 'LOW';
export type Status = 'OPEN' | 'IN_PROGRESS' | 'WAITING' | 'SOLVED' | 'CLOSED';
export type Impact = 'BLOCKED' | 'PARTIAL' | 'QUESTION';
export type Tray = 'UNASSIGNED' | 'MINE' | 'DUE' | 'ALL' | 'SOLVED';

export interface Ticket {
  id: string;
  code: string;
  subject: string;
  topic: Topic;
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
/** NexoSkill mira el aula 60 minutos, si la institución acepta. */
export interface Visit {
  who: string;
  reason: string;
  state: 'WAITING' | 'OPEN' | 'REFUSED' | 'CLOSED' | 'ENDED';
  until: string | null;
}
export type TeamVisit = Visit & {
  /** Lo pidió quien mira: solo esa persona puede entrar. */
  mine: boolean;
  asked_at: string;
};
/** Como lo ve quien preguntó. */
export type OpenTicket = Ticket & {
  area: string | null;
  course: string | null;
  browser: string | null;
  rating: number | null;
  can_write: boolean;
  /** NexoSkill pidió ver el aula. */
  visit?: Visit | null;
  /** En cuántas horas de atención llega la primera respuesta. Null: ya llegó. */
  answer_hours: number | null;
  messages: Message[];
};
export type DeskTicket = Ticket & {
  who: string;
  priority: Priority;
  area_id: string | null;
  area: string | null;
  assignee_id: string | null;
  assignee: string | null;
  /** Null: el reloj está detenido. */
  due_at: string | null;
  tags: string[];
  created_at: string;
};
export interface Brief {
  id: string;
  code: string;
  subject: string;
}
export interface TicketEvent {
  id: string;
  /** Vacío: quien preguntó. */
  who: string;
  what:
    | 'CREATED'
    | 'AREA'
    | 'PRIORITY'
    | 'STATUS'
    | 'PERSON'
    | 'COURSE'
    | 'TAGS'
    | 'MERGED'
    | 'RAISED'
    | 'REOPENED'
    | 'RATED';
  before: string | null;
  after: string | null;
  at: string;
}
export type OpenDeskTicket = DeskTicket & {
  author: string;
  browser: string | null;
  page: string | null;
  impact: Impact | null;
  course: string | null;
  rating: number | null;
  rating_note: string | null;
  merged_into: Brief | null;
  /** Los otros abiertos de la misma persona. */
  others: Brief[];
  messages: (Message & { staff: boolean; internal: boolean })[];
  events: TicketEvent[];
};

export interface DeskFilter {
  tray: Tray;
  page: number;
  area?: string;
  priority?: string;
  status?: string;
  client?: string;
  assignee?: string;
  from?: string;
  tag?: string;
  q?: string;
}
export type DeskPage = Page<DeskTicket> & { counts: Record<Exclude<Tray, 'SOLVED'>, number> };

export interface Area {
  id: string;
  name: string;
  topics: Topic[];
  /** LEAST: llega solo a quien tiene menos abiertos. */
  share: 'MANUAL' | 'LEAST';
  /** 1 es lunes. */
  days: number[];
  opens: string;
  closes: string;
  hours: Record<Priority, number>;
  people: string[];
  lead_id: string | null;
}
export interface Reply {
  id: string;
  title: string;
  body: string;
}
export interface DeskSetup {
  me: string;
  areas: Area[];
  people: { id: string; name: string; away_until: string | null }[];
  replies: Reply[];
  /** Los días en que no se atiende, de este año en adelante. */
  holidays: Holiday[];
}
export interface Holiday {
  day: string;
  name: string;
}
/** Una pregunta de «Ayuda» con su respuesta. */
export interface HelpEntry {
  id: string;
  title: string;
  body: string;
}
export interface ReportSums {
  total: number;
  solved: number;
  late: number;
  /** Minutos, en promedio. */
  first: number | null;
  solution: number | null;
  rating: number | null;
  rated: number;
}
export type DeskReport = ReportSums & {
  areas: (ReportSums & { name: string | null })[];
  topics: { topic: Topic; total: number }[];
  tags: { tag: string; total: number }[];
};
export interface TicketChange {
  area_id?: string;
  priority?: Priority;
  status?: Status;
  assignee_id?: string | null;
  tags?: string[];
  course_id?: string | null;
  note?: string;
}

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

export interface Choices {
  areas: { id: string; name: string }[];
  courses: { id: string; title: string }[];
}
export interface Question {
  subject: string;
  topic?: Topic;
  area_id?: string;
  impact?: Impact;
  course_id?: string;
  raised_from?: string;
  page?: string;
  body: string;
}

/** Mis consultas. */
export const support = {
  list: (signal: AbortSignal) =>
    request<Data<Ticket[]> & { total?: number }>('GET', '/support', { signal }).then(listed),
  open: (id: string, signal: AbortSignal) =>
    request<Data<OpenTicket>>('GET', `/support/${id}`, { signal }).then(data),
  /** Lo que más se pregunta, según quién soy. */
  help: (signal: AbortSignal) =>
    request<Data<HelpEntry[]>>('GET', '/support/help', { signal }).then(data),
  /** Las áreas de NexoSkill, para la administración, y mis cursos. */
  choices: (signal: AbortSignal) =>
    request<Data<Choices>>('GET', '/support/choices', { signal }).then(data),
  ask: (body: Question) => request<Data<OpenTicket>>('POST', '/support', { body }).then(data),
  rate: (id: string, rating: number, rating_note: string) =>
    request<Data<OpenTicket>>('POST', `/support/${id}/rating`, {
      body: { rating, rating_note },
    }).then(data),
  add: (id: string, body: string) =>
    request<Data<OpenTicket>>('POST', `/support/${id}`, { body: { body } }).then(data),
  solved: (id: string) => request<Data<OpenTicket>>('POST', `/support/${id}/solved`).then(data),
  decideVisit: (id: string, accept: boolean) =>
    request<Data<OpenTicket>>('POST', `/support/${id}/visit`, { body: { accept } }).then(data),
  closeVisit: (id: string) =>
    request<Data<OpenTicket>>('DELETE', `/support/${id}/visit`).then(data),
};

const visitAt = (id: string) => `/platform/support/${id}/visit`;
/** El lado de NexoSkill de la misma visita. */
export const teamVisit = {
  show: (id: string, signal?: AbortSignal) =>
    request<Data<TeamVisit | null>>('GET', visitAt(id), signal ? { signal } : {}).then(data),
  ask: (id: string, reason: string) =>
    request<Data<TeamVisit>>('POST', visitAt(id), { body: { reason } }).then(data),
  open: (id: string) =>
    request<Data<{ url: string }>>('POST', `${visitAt(id)}/open`).then((r) => r.data.url),
  close: (id: string) => request<Data<TeamVisit>>('DELETE', visitAt(id)).then(data),
};

/** Las que se atienden: las de la institución, o las que las instituciones le hacen a NexoSkill. */
const deskAt = (base: string) => ({
  platform: base.startsWith('/platform'),
  list: (filter: DeskFilter, signal: AbortSignal) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(filter)) if (value) query.set(key, String(value));
    return request<DeskPage>('GET', `${base}?${query.toString()}`, { signal });
  },
  open: (id: string, signal: AbortSignal) =>
    request<Data<OpenDeskTicket>>('GET', `${base}/${id}`, { signal }).then(data),
  say: (id: string, body: { body: string; internal?: boolean; solve?: boolean; tell?: string[] }) =>
    request<Data<OpenDeskTicket>>('POST', `${base}/${id}`, { body }).then(data),
  change: (id: string, body: TicketChange) =>
    request<Data<OpenDeskTicket>>('PUT', `${base}/${id}`, { body }).then(data),
  merge: (id: string, into: string) =>
    request<Data<OpenDeskTicket>>('POST', `${base}/${id}/merge`, { body: { into } }).then(data),
  take: (body: {
    client?: string;
    person: string;
    subject: string;
    area_id: string;
    impact: Impact;
    body: string;
  }) => request<Data<OpenDeskTicket>>('POST', base, { body }).then(data),
  /** Las instituciones: solo para el equipo de NexoSkill. */
  clients: (signal: AbortSignal) =>
    base.startsWith('/platform')
      ? request<Data<{ id: string; name: string }[]>>('GET', `${base}/clients`, { signal }).then(
          data,
        )
      : Promise.resolve([]),
  /** Quién pudo preguntar: en NexoSkill, la administración de esa institución; en una institución, por su nombre. */
  people: (of: string, signal: AbortSignal) =>
    of === ''
      ? Promise.resolve([])
      : request<Data<{ id: string; name: string }[]>>(
          'GET',
          base.startsWith('/platform')
            ? `${base}/clients/${of}/people`
            : `${base}/people?q=${encodeURIComponent(of)}`,
          { signal },
        ).then(data),
  courses: (signal: AbortSignal) =>
    request<Data<{ id: string; title: string }[]>>('GET', `${base}/courses`, { signal }).then(data),
  report: (from: string, to: string, signal: AbortSignal) =>
    request<Data<DeskReport>>('GET', `${base}/report?from=${from}&to=${to}`, { signal }).then(data),
  setup: (signal: AbortSignal) =>
    request<Data<DeskSetup>>('GET', `${base}/setup`, { signal }).then(data),
  saveArea: (id: string | null, body: Omit<Area, 'id'>) =>
    request<Data<DeskSetup>>(id ? 'PUT' : 'POST', `${base}/setup/areas${id ? `/${id}` : ''}`, {
      body,
    }).then(data),
  removeArea: (id: string) =>
    request<Data<DeskSetup>>('DELETE', `${base}/setup/areas/${id}`).then(data),
  away: (person: string, away_until: string | null) =>
    request<Data<DeskSetup>>('PUT', `${base}/setup/people/${person}`, {
      body: { away_until },
    }).then(data),
  saveHolidays: (holidays: Holiday[]) =>
    request<Data<DeskSetup>>('PUT', `${base}/setup/holidays`, { body: { holidays } }).then(data),
  saveReply: (id: string | null, body: { title: string; body: string }) =>
    request<Data<DeskSetup>>(id ? 'PUT' : 'POST', `${base}/setup/replies${id ? `/${id}` : ''}`, {
      body,
    }).then(data),
  removeReply: (id: string) =>
    request<Data<DeskSetup>>('DELETE', `${base}/setup/replies/${id}`).then(data),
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
