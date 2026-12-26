import { request } from '../http';
import type { SolutionKind } from '../landing/api';

export type Origin = 'DEMO' | 'CONTACT' | 'TRIAL' | 'TEACHER';
export type Stage = 'NEW' | 'TALKING' | 'PROPOSAL' | 'WON' | 'LOST';

export interface Lead {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  /** El curso que le interesa o, en NexoSkill, su institución. */
  interest: string | null;
  size: number | null;
  message: string | null;
  source: 'WEB' | 'MANUAL';
  /** Solo en NexoSkill: qué tipo de institución es y desde qué página escribió. */
  kind?: SolutionKind | null;
  origin?: Origin | null;
  stage: Stage;
  next_step: string | null;
  /** AAAA-MM-DD */
  next_on: string | null;
  late: boolean;
  /** Aceptó que le escriban. */
  consented: boolean;
  at: string;
}
export interface OpenLead extends Lead {
  notes: { author: string; body: string; at: string }[];
}
export interface LeadPage {
  data: Lead[];
  counts: Record<Stage, number>;
  meta: { total: number; page: number; pages: number };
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

interface Data<T> {
  data: T;
}
const data = <T>(r: Data<T>) => r.data;

/** Los de una institución y los de NexoSkill se atienden igual. */
const leadsAt = (base: string) => ({
  list: (stage: Stage, q: string, page: number, signal: AbortSignal) =>
    request<LeadPage>(
      'GET',
      `${base}?${new URLSearchParams({ stage, q, page: String(page) }).toString()}`,
      { signal },
    ),
  open: (id: string, signal: AbortSignal) =>
    request<Data<OpenLead>>('GET', `${base}/${id}`, { signal }).then(data),
  add: (body: LeadInput) => request<Data<OpenLead>>('POST', base, { body }).then(data),
  change: (id: string, body: { stage: Stage; next_step: string; next_on: string }) =>
    request<Data<OpenLead>>('PUT', `${base}/${id}`, { body }).then(data),
  note: (id: string, body: string) =>
    request<Data<OpenLead>>('POST', `${base}/${id}/notes`, { body: { body } }).then(data),
  remove: (id: string) => request<undefined>('DELETE', `${base}/${id}`),
});
export type LeadsApi = ReturnType<typeof leadsAt>;
export const institutionLeads = leadsAt('/sales/leads');
export const platformLeads = leadsAt('/platform/leads');

export const askNexoSkill = (body: LeadInput & { kind: SolutionKind | ''; origin: Origin }) =>
  request<undefined>('POST', '/landing/leads', { body });
export const askInstitution = (body: LeadInput, product: { id: string; bundle: boolean } | null) =>
  request<undefined>('POST', '/web/leads', {
    body: { ...body, product_id: product?.id ?? null, bundle: product?.bundle ?? false },
  });
