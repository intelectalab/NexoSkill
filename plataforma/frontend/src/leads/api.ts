import { utm } from '../utm';
import { asApiError, request } from '../http';
import type { OwnField } from '../institution/api';
import type { SolutionKind } from '../landing/api';
import type { ContactRow } from '../ui/ContactRows';

export type Origin = 'DEMO' | 'CONTACT' | 'TRIAL' | 'TEACHER' | 'PRESENT';
export type StageKind = 'NEW' | 'OPEN' | 'TRIAL' | 'WON' | 'LOST';
export type Source =
  'WEB' | 'WHATSAPP' | 'PHONE' | 'BLOG' | 'REFERRAL' | 'TEACHER' | 'EVENT' | 'IMPORT' | 'MANUAL';
export type TaskKind = 'TASK' | 'CALL' | 'WHATSAPP' | 'EMAIL' | 'MEETING' | 'TRIAL';
export type NoteKind = 'NOTE' | 'CALL' | 'WHATSAPP' | 'EMAIL' | 'MEETING' | 'SYSTEM';
export type When = 'NEW7' | 'NEW30' | 'QUIET7' | 'TODAY' | 'LATE' | 'NONE';
export type ProposalStatus = 'SENT' | 'ACCEPTED' | 'REJECTED';

export interface Stage {
  id: string;
  name: string;
  kind: StageKind;
  /** De cada 100, cuántos terminan ganándose. */
  chance: number;
}

/** Lo próximo que hay que hacer con alguien. */
export interface Step {
  id: string;
  kind: TaskKind;
  title: string;
  /** AAAA-MM-DD */
  on: string;
  time: string | null;
}
export interface Task extends Step {
  url: string | null;
  done: boolean;
}
export type Todo = Task & { lead: { id: string; name: string; interest: string | null } };

export interface Lead {
  id: string;
  /** El nombre completo. Una institución guarda además nombres y apellidos por separado. */
  name: string;
  first_name?: string;
  last_name?: string | null;
  /** El curso o el paquete que le interesa; en NexoSkill, el plan. Null: es algo que pidió y no se ofrece. */
  product?: string | null;
  /** Los datos que agregó la institución: id del campo → valor. */
  own?: Record<string, string>;
  email: string | null;
  phone: string | null;
  /** Con su país, solo dígitos. Null: no se sabe de qué país es. */
  phone_full?: string | null;
  /** El curso que le interesa o, en NexoSkill, su institución. */
  interest: string | null;
  /** Dónde trabaja. Solo en una institución. */
  company?: string | null;
  size: number | null;
  source: Source;
  /** Solo en NexoSkill: qué tipo de institución es. */
  kind: SolutionKind | null;
  stage_id: string;
  owner_id: string | null;
  owner: string | null;
  amount: string | null;
  close_on: string | null;
  plan: string | null;
  tags: string[];
  no_contact: boolean;
  /** El aula que ya se le creó. */
  client_id: string | null;
  trial_until: string | null;
  at: string;
  last_at: string | null;
  next: Step | null;
}
export interface Contact {
  id: string;
  name: string;
  job: string | null;
  email: string | null;
  phone: string | null;
  phone_full?: string | null;
  /** Quien decide la compra o quien solo la gestiona. */
  part?: 'DECIDES' | 'HANDLES' | null;
}
export interface Proposal {
  id: string;
  title: string;
  amount: string | null;
  sent_on: string;
  valid_until: string | null;
  status: ProposalStatus;
  note: string | null;
}
export interface Note {
  id: string;
  kind: NoteKind;
  minutes: number | null;
  author: string;
  body: string;
  at: string;
}
export type Twin = Pick<Lead, 'id' | 'name' | 'interest'>;
export interface OpenLead extends Lead {
  message: string | null;
  /** Desde qué página escribió. */
  origin: Origin | null;
  ruc: string | null;
  city: string | null;
  uses_now: string | null;
  /** Aceptó que le escriban. */
  consented: boolean;
  /** Lo que traía el enlace del anuncio por el que llegó. */
  campaign?: Record<string, string> | null;
  lost_reason: string | null;
  notes: Note[];
  tasks: Task[];
  contacts: Contact[];
  proposals: Proposal[];
  /** Quienes tienen el mismo correo, teléfono o RUC. */
  twins: Twin[];
}

export interface Filters {
  /** «me», «none» o el identificador de alguien del equipo. */
  owner?: string;
  stage?: string;
  kind?: string;
  source?: string;
  plan?: string;
  tag?: string;
  when?: string;
  q?: string;
  /** Del anuncio por el que llegó. */
  campaign?: string;
  /** El del teléfono: PE, CO… */
  country?: string;
  /** Parte del cargo de uno de sus contactos. */
  job?: string;
  /** A quién anunciarle un curso de esa categoría. */
  area?: string;
  /** Por un dato propio: id del campo → lo que contiene. */
  own?: Record<string, string>;
}
export interface SavedView {
  id: string;
  name: string;
  shared: boolean;
  mine: boolean;
  filters: Filters;
}
export interface CrmSetup {
  me: string;
  stages: Stage[];
  people: { id: string; name: string }[];
  plans: string[];
  interests: string[];
  /** Lo que pidieron y no se ofrece. */
  others?: string[];
  products?: { id: string; title: string; bundle: boolean }[];
  fields?: OwnField[];
  /** Las categorías de cursos. */
  areas?: { id: string; name: string }[];
  campaigns?: string[];
  country?: string | null;
  /** De qué países son los teléfonos que hay. */
  countries?: string[];
  /** Teléfonos que no dicen de qué país son. */
  unsure_phones?: number;
  tags: string[];
  views: SavedView[];
  summary: {
    today: number;
    open: string;
    expected: { month: string; amount: string } | null;
    one_of: number | null;
  };
}
export interface Column {
  id: string;
  count: number;
  amount: string;
  data: Lead[];
}
export interface LeadPage {
  data: Lead[];
  meta: { total: number; page: number; pages: number };
}
export interface Forecast {
  months: { month: string | null; open: string; likely: string; count: number; won: string }[];
  stages: { id: string; name: string; days: number | null }[];
  sources: { source: Source; closed: number; won: number }[];
  others?: { name: string; count: number }[];
  /** Qué trajo cada campaña. `clients`, solo en NexoSkill: cuántas ya tienen su aula. */
  campaigns?: { name: string; count: number; won: number; clients: number | null }[];
}
export interface LeadInput {
  name: string;
  email: string;
  phone: string;
  interest: string;
  size: string;
  message: string;
  consent: boolean;
}
/** Lo demás que se anota al registrar a alguien. `own` y `company`, solo en una institución. */
export interface LeadDetails {
  last_name: string;
  /** Vacío: `interest` es un texto. */
  product: string;
  own: Record<string, string>;
  company?: string;
  phone_country?: string;
  contacts: ContactRow[];
}
export type LeadChange = Partial<{
  company: string;
  phone_country: string;
  last_name: string;
  product: string;
  own: Record<string, string>;
  name: string;
  email: string;
  phone: string;
  interest: string;
  size: string;
  source: string;
  kind: string;
  plan: string;
  amount: string;
  close_on: string;
  ruc: string;
  city: string;
  uses_now: string;
  no_contact: boolean;
  owner_id: string | null;
  tags: string[];
  stage_id: string;
  lost_reason: string;
}>;
export type Bulk =
  | { do: 'owner'; owner_id: string | null }
  | { do: 'tag'; tag: string }
  | { do: 'stage'; stage_id: string; lost_reason?: string }
  | { do: 'mail'; subject: string; body: string };
export interface TaskInput {
  title: string;
  kind: TaskKind;
  on: string;
  time: string;
  url: string;
  invite: boolean;
}
export interface Imported {
  created: number;
  /** Los que llegaron sin país en el teléfono: se tomó el de la institución. */
  assumed?: number;
  repeated: { row: number; name: string }[];
  errors: { row: number; message: string }[];
}

interface Data<T> {
  data: T;
}
const data = <T>(r: Data<T>) => r.data;
export const filterQuery = ({ own = {}, ...filters }: Filters, more: Record<string, string> = {}) =>
  new URLSearchParams(
    [
      ...(Object.entries(filters) as [string, string][]),
      ...Object.entries(own).map(([id, value]): [string, string] => [`own[${id}]`, value]),
      ...Object.entries(more),
    ].filter(([, v]) => v),
  );

/** Los de una institución y los de NexoSkill se atienden igual. */
const leadsAt = (base: string, path: string) => {
  const one = (method: 'POST' | 'PUT' | 'DELETE', at: string, body?: unknown) =>
    request<Data<OpenLead>>(method, `${base}/${at}`, { body }).then(data);
  const get = <T>(at: string, signal: AbortSignal) =>
    request<Data<T>>('GET', `${base}/${at}`, { signal }).then(data);
  const setup = (method: 'POST' | 'PUT' | 'DELETE', at: string, body?: unknown) =>
    request<Data<CrmSetup>>(method, `${base}/${at}`, { body }).then(data);
  type Part = 'tasks' | 'contacts' | 'proposals';
  return {
    /** Dónde se abre en la pantalla. */
    path,
    /** Dónde se pide, sin lo que va delante. */
    base,
    files: `/api/v1${base}/files/`,
    setup: (signal: AbortSignal) => get<CrmSetup>('setup', signal),
    list: (
      filters: Filters,
      page: number,
      signal: AbortSignal,
      sort: { by: string; down: boolean } = { by: '', down: false },
    ) =>
      request<LeadPage>(
        'GET',
        `${base}?${filterQuery(filters, { page: String(page), sort: sort.by, down: sort.down ? '1' : '' }).toString()}`,
        {
          signal,
        },
      ),
    board: (f: Filters, signal: AbortSignal) =>
      get<Column[]>(`board?${filterQuery(f).toString()}`, signal),
    agenda: (f: Filters, signal: AbortSignal) =>
      get<Todo[]>(`agenda?${filterQuery(f).toString()}`, signal),
    forecast: (f: Filters, signal: AbortSignal) =>
      get<Forecast>(`forecast?${filterQuery(f).toString()}`, signal),
    exportUrl: (f: Filters, ids: string[] = []) => {
      const wanted = filterQuery(f);
      ids.forEach((id) => wanted.append('ids[]', id));
      return `/api/v1${base}/export?${wanted.toString()}`;
    },
    open: (id: string, signal: AbortSignal) => get<OpenLead>(id, signal),
    /** Si ya hay alguien con ese correo o teléfono, responde quiénes son en vez de repetirlo. */
    add: (body: LeadInput & { source: Source } & Partial<LeadDetails>, anyway: boolean) =>
      request<Data<OpenLead>>('POST', base, { body: { ...body, anyway } }).then(
        data,
        (e: unknown) => {
          const twins = (asApiError(e).body as { twins?: Twin[] } | null)?.twins;
          if (!twins) throw e;
          return { twins };
        },
      ),
    change: (id: string, body: LeadChange) => one('PUT', id, body),
    remove: (id: string) => request<undefined>('DELETE', `${base}/${id}`),
    note: (id: string, body: { body: string; kind: NoteKind; minutes: string; tell: string[] }) =>
      one('POST', `${id}/notes`, body),
    mail: (id: string, body: { subject: string; body: string }) => one('POST', `${id}/mail`, body),
    /** Agrega o cambia una tarea, un contacto o una propuesta. */
    put: (id: string, part: Part, row: string | null, body: object) =>
      one(row ? 'PUT' : 'POST', `${id}/${part}${row ? `/${row}` : ''}`, body),
    drop: (id: string, part: Part, row: string) => one('DELETE', `${id}/${part}/${row}`),
    several: (ids: string[], what: Bulk) =>
      request<Data<{ done: number; skipped: number }>>('POST', `${base}/several`, {
        body: { ids, ...what },
      }).then(data),
    import: (file: File) => {
      const body = new FormData();
      body.set('file', file);
      return request<Data<Imported>>('POST', `${base}/import`, { body }).then(data);
    },
    stages: (stages: Partial<Stage>[]) => setup('PUT', 'stages', { stages }),
    saveView: (id: string | null, body: { name: string; shared: boolean; filters: Filters }) =>
      setup(id ? 'PUT' : 'POST', `views${id ? `/${id}` : ''}`, body),
    dropView: (id: string) => setup('DELETE', `views/${id}`),
  };
};
export type LeadsApi = ReturnType<typeof leadsAt>;
export const institutionLeads = leadsAt('/sales/leads', '/ventas/prospectos');
export const platformLeads = leadsAt('/platform/leads', '/prospectos');

/** Con lo que nace el aula de un prospecto. */
export interface ClientInput {
  trial: boolean;
  invite: boolean;
  first_name: string;
  last_name: string;
  email: string;
}
export const makeClient = (lead: string, body: object) =>
  request<Data<OpenLead>>('POST', `/platform/leads/${lead}/client`, { body }).then(data);

export const askNexoSkill = (
  body: LeadInput & { kind: SolutionKind | ''; origin: Origin; phone_country: string },
) => request<undefined>('POST', '/landing/leads', { body: { ...body, utm: utm() } });
export const askInstitution = (
  body: LeadInput & { phone_country?: string; choice?: string },
  product: { id: string; bundle: boolean } | null,
) =>
  request<undefined>('POST', '/web/leads', {
    body: {
      ...body,
      product_id: product?.id ?? null,
      bundle: product?.bundle ?? false,
      utm: utm(),
    },
  });
