import { request } from '../http';
import type { Method, PayForm, PayResult, PaySource } from './api';

/** PAUSED: no entra a sus cursos. Nunca donde paga la familia. */
export type MonthState = 'PAID' | 'DUE' | 'EXTENDED' | 'LATE' | 'PAUSED';
export type MonthFilter = 'ALL' | 'UNPAID' | 'PAID';

export interface Fee {
  is_on: boolean;
  name: string;
  amount: string;
  due_day: number;
  grace_days: number;
  pauses: boolean;
}
interface Charge {
  id: string;
  /** El primer día de ese mes, AAAA-MM-DD */
  month: string;
  name: string;
  amount: string;
  due_on: string;
  extended_to: string | null;
  state: MonthState;
  paid_at: string | null;
  method: Method | null;
  /** Un pago en línea que todavía se comprueba. */
  checking: boolean;
}
export type PersonCharge = Charge & {
  student_id: string;
  who: string;
  payers: string[];
  last: { at: string; method: Method } | null;
};
export type MyCharge = Charge & { online: boolean };

export interface MonthlyPage {
  payer: 'FAMILY' | 'STUDENT';
  may_pause: boolean;
  fee: Fee | null;
  instructions: string | null;
  first_on: string | null;
  numbers: { month: string; paid: number; total: number; collected: string; owed: string };
  data: PersonCharge[];
  meta: { total: number; page: number; pages: number };
}
export interface MyMonths {
  on: boolean;
  instructions: string | null;
  due: MyCharge[];
  history: MyCharge[];
}
export type MonthForm = Omit<PayForm, 'number' | 'course_id' | 'plan'>;

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;
/** Lo de un hijo, o lo propio. */
const of = (child: string | null) => (child === null ? '/monthly' : `/family/${child}/monthly`);

export const monthly = {
  page: (show: MonthFilter, q: string, page: number, signal: AbortSignal) =>
    request<MonthlyPage>(
      'GET',
      `/sales/monthly?${new URLSearchParams({ show, q, page: String(page) }).toString()}`,
      { signal },
    ),
  save: (body: Fee) => request<MonthlyPage>('PUT', '/sales/monthly', { body }),
  collect: (id: string, body: { method: string; reference: string }) =>
    request('POST', `/sales/monthly/${id}/pay`, { body }),
  undo: (id: string) => request('POST', `/sales/monthly/${id}/undo`),
  extend: (id: string) => request('POST', `/sales/monthly/${id}/extend`),
  mine: (child: string | null, signal: AbortSignal) =>
    request<Data<MyMonths>>('GET', of(child), { signal }).then(data),
  form: (id: string, child: string | null, signal: AbortSignal) =>
    request<Data<MonthForm>>('GET', `${of(child)}/${id}/online`, { signal }).then(data),
  pay: (id: string, child: string | null, body: PaySource) =>
    request<Data<PayResult>>('POST', `${of(child)}/${id}/online`, { body }).then(data),
  leave: (id: string, child: string | null) =>
    request<Data<{ url: string }>>('POST', `${of(child)}/${id}/online/leave`).then(
      (r) => r.data.url,
    ),
  back: (id: string, child: string | null) =>
    request<Data<PayResult>>('POST', `${of(child)}/${id}/online/back`).then(data),
};
