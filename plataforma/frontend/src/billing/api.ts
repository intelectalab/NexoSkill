import { request } from '../http';

/** Cómo va: al día, atrasada en su pago, solo para mirar, o cerrada. */
export type PlanState = 'TRIAL' | 'ACTIVE' | 'LATE' | 'READ_ONLY' | 'ENDED';
export type Period = 'MONTH' | 'CYCLE' | 'YEAR';
export type Method = 'YAPE' | 'TRANSFER' | 'DEPOSIT';
/** Sin número: no tiene límite. */
export type Limit = number | null;

export interface Used {
  key: string;
  name: string;
  used: number;
  limit: Limit;
}
/** Cuántos alumnos entraron en un mes, «2027-01». */
export interface ActiveMonth {
  month: string;
  students: number;
  /** De esos, los que ya se eliminaron: siguen en el total, sin nombre. */
  unnamed?: number;
}
export interface Payment {
  id: string;
  plan_name: string;
  amount: number;
  method: Method;
  reference: string;
  paid_on: string;
  covers_from: string;
  covers_to: string;
}
export interface Offered {
  id: string;
  name: string;
  price_month: number;
  price_year: number | null;
  trial_days: number | null;
  limits: Record<string, Limit>;
}
export interface MyPlan {
  name: string;
  state: PlanState;
  trial: boolean;
  price: number;
  period: Period;
  ends_on: string | null;
  closes_on: string | null;
  usage: Used[];
  /** Lo que ocupan las entregas de los alumnos: no cuenta en el plan. */
  student_files_mb?: number;
  /** Del más nuevo al más antiguo; el primero es el que corre. */
  months?: ActiveMonth[];
  /** Lo que se le dio por encima de su plan. */
  thanks: { key: string; name: string; limit: Limit; until: string | null }[];
  amounts: { key: string; name: string; limit: Limit }[];
  features: { key: string; name: string; on: boolean }[];
  next: { on: string; note: string; changes: string[] } | null;
  payments: Payment[];
  /** Cuántos hay, aunque lleguen los últimos. */
  payments_total?: number;
  plans: Offered[];
}

const planAt = (path: string) => ({
  sheet: (month: string) => `/api/v1${path}/students/${month}`,
  show: (signal: AbortSignal) =>
    request<{ data: MyPlan | null }>('GET', path, { signal }).then(({ data }) => ({ plan: data })),
  ask: (plan: string, message: string, coupon: string) =>
    request<undefined>('POST', `${path}/request`, { body: { plan, message, coupon } }),
});
export const myPlan = planAt('/institution/plan');
/** En la cuenta personal de un docente, el plan es suyo. */
export const teacherPlan = planAt('/teacher/plan');
