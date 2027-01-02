import type { ActiveMonth, Limit, Method, Payment, Period, PlanState } from '../billing/api';
import { request } from '../http';

export interface PlanKey {
  key: string;
  name: string;
  kind: 'COUNT' | 'AMOUNT' | 'FEATURE';
}
export interface PlanInput {
  name: string;
  price_month: number | string;
  price_year: number | string | null;
  public: boolean;
  active: boolean;
  limits: Record<string, Limit>;
}
export interface Plan extends PlanInput {
  id: string;
  audience: 'INSTITUTION' | 'TEACHER';
  price_month: number;
  price_year: number | null;
  trial_days: number | null;
  use: {
    accounts: number;
    storage_mb: number;
    /** Lo que cuestan, en dólares: la IA de este mes y el espacio de hoy. Null: falta cuánto cuesta un GB. */
    ai_usd: number;
    storage_usd: number | null;
    /** Cuántas empezaron con este plan de prueba y ya pagan. */
    paid: number;
    /** De cada límite, cuántas llegan al 80 % y cuántas al 100 %. */
    near: Record<string, number>;
    full: Record<string, number>;
  };
}
export interface PlanList {
  plans: Plan[];
  keys: PlanKey[];
  notice_days: number;
  /** Cuánto pueden pasarse de alumnos, en %, antes de dejar de crear cuentas. */
  student_margin?: number;
}

export interface Subscription {
  id: string;
  name: string;
  state: PlanState;
  trial: boolean;
  price: number;
  period: Period;
  started_on: string;
  ends_on: string | null;
  next_on: string | null;
  next_note: string | null;
}
interface Amount {
  used: number;
  limit: Limit;
}
export interface Client {
  id: string;
  name: string;
  suspended: boolean;
  last_seen_at: string | null;
  plan: Subscription | null;
  /** «used»: los que entraron este mes. «enrolled»: todos los que tienen cuenta. */
  students: Amount & { enrolled?: number };
  storage_mb: Amount;
}
/** Una cuenta de docente y hasta dónde llegó. */
export interface TeacherAccount {
  id: string;
  name: string;
  created_at: string;
  last_seen_at: string | null;
  bank: boolean;
  shared: boolean;
  answers: number;
  enough: boolean;
  presented: boolean;
  /** La institución que llegó por su presentación y abrió su aula, y la que además pagó. */
  trial: string | null;
  bought: string | null;
}
export interface ClientPayment extends Payment {
  tenant_id: string;
  client: string;
  kind: 'RENEW' | 'UPGRADE';
  voided_at: string | null;
  void_reason: string | null;
  coupon_code: string | null;
  percent_off: number | null;
  by: string;
}
export interface OneClient {
  id: string;
  name: string;
  slug: string;
  status: 'ACTIVE' | 'SUSPENDED';
  created_at: string;
  last_seen_at: string | null;
  plan: Subscription | null;
  usage: ({ key: string } & Amount)[];
  student_files_mb?: number;
  months?: ActiveMonth[];
  overrides: {
    id: string;
    key: string;
    value: Limit;
    until: string | null;
    reason: string;
    by: string;
  }[];
  payments: ClientPayment[];
  /** Cuántos hay, aunque lleguen los últimos. */
  payments_total?: number;
}
export interface Money {
  monthly: number;
  yearly: number;
  per_client: number | null;
  overdue: number;
  late: Client[];
  payments: ClientPayment[];
  /** Cuántos hay, aunque lleguen los últimos. */
  payments_total?: number;
}
export interface PaymentInput {
  kind: 'RENEW' | 'UPGRADE';
  plan_id: string;
  amount: string;
  method: Method;
  reference: string;
  paid_on: string;
  period: Period;
  covers_to: string | null;
  coupon: string;
}

const get =
  <T>(path: string) =>
  (signal: AbortSignal) =>
    request<{ data: T }>('GET', `/platform${path}`, { signal }).then(({ data }) => data);
const send = <T>(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) =>
  request<{ data: T }>(method, `/platform${path}`, { body }).then(({ data }) => data);

export const plansApi = {
  all: get<PlanList>('/plans'),
  save: (id: string | null, body: PlanInput) =>
    send<PlanList>(id ? 'PUT' : 'POST', `/plans${id ? `/${id}` : ''}`, body),
  sheet: (id: string, month: string) => `/api/v1/platform/clients/${id}/students/${month}`,
  margin: (percent: string) => send<PlanList>('PUT', '/plans/margin', { percent }),
  announce: (id: string, body: { on: string; note: string }) =>
    send<{ told: number }>('POST', `/plans/${id}/announce`, body),
  clients: get<Client[]>('/clients'),
  teachers: get<TeacherAccount[]>('/teachers'),
  money: get<Money>('/money'),
  client: (id: string) => get<OneClient>(`/clients/${id}`),
  put: (
    id: string,
    body: { plan_id: string; price: string; period: Period; ends_on: string | null },
  ) => send<OneClient>('PUT', `/clients/${id}/plan`, body),
  pay: (id: string, body: PaymentInput) => send<OneClient>('POST', `/clients/${id}/payments`, body),
  void: (id: string, payment: string, reason: string) =>
    send<OneClient>('POST', `/clients/${id}/payments/${payment}/void`, { reason }),
  grant: (
    id: string,
    body: { key: string; value: number | null; until: string | null; reason: string },
  ) => send<OneClient>('POST', `/clients/${id}/grants`, body),
  removeGrant: (id: string, grant: string) =>
    send<OneClient>('DELETE', `/clients/${id}/grants/${grant}`),
};
