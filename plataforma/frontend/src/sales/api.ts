import type { ScopeCategory } from './CourseScope';
import type { ContactRow } from '../ui/ContactRows';
import type { Difficulty } from '../courses/api';
import type { ActivityQuestion } from '../questions/api';
import type { Scene } from '../questions/board/draft';
import { request } from '../http';
import type { ImportResult } from '../institution/api';

export type OrderStatus = 'PENDING' | 'REVIEW' | 'PAID' | 'CANCELLED' | 'REFUNDED';
/** Los que elige una persona. ONLINE lo pone la plataforma al cobrar. */
export type ByHand = 'YAPE' | 'PLIN' | 'TRANSFER' | 'DEPOSIT' | 'CASH' | 'CARD';
export type Method = ByHand | 'ONLINE';
/** Cómo se filtran: lo anulado y lo devuelto van juntos. */
export type Filter = Exclude<OrderStatus, 'REFUNDED'>;

export interface Order {
  id: string;
  number: number;
  /** Los montos llegan escritos, como «120.50». */
  total: string;
  status: OrderStatus;
  method: Method | null;
  reference: string | null;
  /** La constancia que adjuntó. Sin enlace: el antivirus todavía la revisa. */
  receipt?: { name: string; status: string; url: string | null } | null;
  reason: string | null;
  at: string;
  paid_at: string | null;
  bundle: string | null;
  coupon: string | null;
  discount: string;
  /** Las cuotas de una misma compra. */
  plan_id: string | null;
  /** Es un mes de un plan. */
  subscription_id: string | null;
  part: number;
  parts: number;
  /** AAAA-MM-DD */
  due_on: string | null;
  late: boolean;
  /** Hay un pago en línea del que todavía no se sabe si se cobró. */
  checking: boolean;
  /** INITIAL y MODULE: se vendió por módulos, y cada pago abre los suyos. */
  kind: 'NORMAL' | 'INITIAL' | 'MODULE';
  opens: string[];
  /** La institución lo matriculó y debe esto: no lo anula solo. */
  by_hand?: boolean;
  /** Varias cuotas pagadas en una sola operación: cuántas y cuánto suman. */
  together: { parts: number; total: string } | null;
  items: { course_id: string | null; title: string; price: string }[];
}
export type SaleOrder = Order & {
  who: string;
  /** Lo que cuenta en la lista: lo avisado junto va en un solo renglón. */
  amount?: string;
  /** Quién la registró o confirmó su pago. Nulo: lo hizo quien compra. */
  by?: string | null;
  /** Con qué cuenta se cobró en línea, si se cobró así. */
  gateway?: 'CULQI' | 'MERCADOPAGO' | null;
};
/** online: ahora mismo se puede pagar con tarjeta o Yape. */
export type MyOrder = Order & { online: boolean };

/** Lo que necesita el formulario de la pasarela. */
export interface PayForm {
  /** Se paga en la página de Mercado Pago, no aquí. */
  away?: boolean;
  public_key: string;
  cents: number;
  total: string;
  title: string;
  number: number;
  course_id: string | null;
  /** Paga un mes de su plan. */
  plan: boolean;
  email: string;
  first_name: string;
  last_name: string;
}
/** Lo que dio el formulario en lugar de la tarjeta. */
export interface PaySource {
  source: string;
  email: string;
  device: string | null;
  challenge?: Record<string, string | null>;
}
export interface PayResult {
  /** CHALLENGE: el banco quiere comprobar quién paga. UNKNOWN: se cortó y puede haberse cobrado. */
  status: 'PAID' | 'CHALLENGE' | 'FAILED' | 'UNKNOWN';
  message: string | null;
}
/** La cuenta con la que cobra la institución. La llave privada nunca vuelve al navegador. */
export interface Connection {
  provider?: 'CULQI' | 'MERCADOPAGO';
  /** Entre cuánto y cuánto admite por cobro. */
  least?: string;
  most?: string;
  public_key: string;
  secret_last: string;
  live: boolean;
  connected_at: string;
}

/** Un pago por módulo: cuándo, cuánto y qué abre. El 0 es el pago inicial. */
export interface PlanPart {
  part: number;
  /** AAAA-MM-DD. Null: se paga por avance, sin fechas. */
  due_on: string | null;
  amount: string;
  opens: string[];
  /** Esta cuota también toca al terminar ese módulo. */
  after?: string | null;
}
/** Cómo se paga un curso que se vende por módulos. */
export interface ModulePlan {
  initial: string;
  /** Lo que se paga el día en que se compra. */
  start: string;
  calendar: PlanPart[];
  total: string;
  /** Pagando todo junto. */
  full: string;
  full_discount: number;
  in_order: boolean;
  opens_unpaid: boolean;
  paid_certificate: boolean;
  /** Pagar antes abre antes. */
  may_advance?: boolean;
  due_by?: DueBy;
}

interface ForSale {
  id: string;
  title: string;
  summary: string | null;
  price: string;
  /** En cuántas cuotas, como máximo. */
  parts: number;
  enrolled: boolean;
  order: { id: string; status: 'PENDING' | 'REVIEW' } | null;
}
/** Lo que un curso en venta dice de sí. */
export interface AboutCourse {
  drawing?: string | null;
  world?: number | null;
  category?: string | null;
  difficulty?: Difficulty | null;
  goals?: string | null;
  mode?: 'GUIDED' | 'SELF' | null;
  hours?: number | null;
  starts_on?: string | null;
  /** Por qué no recibe a nadie: sin cupos, o fuera de sus fechas. */
  closed?: string | null;
}
export interface CatalogCourse extends ForSale, AboutCourse {
  cover: Scene | null;
  sections: { title: string; items: number }[];
  /** Cuántas secciones se prueban sin pagar. */
  free: number;
  /** Ya lo está probando. */
  trial: boolean;
  modules?: ModulePlan | null;
  /** No le quedan cupos, y en qué puesto espera uno quien mira. */
  full?: boolean;
  waiting?: number | null;
  /** Gratuito: se entra sin pagar, con o sin clave. Null: se vende. */
  with_key?: boolean | null;
}
export interface CatalogBundle extends ForSale {
  courses: string[];
}
/** Un plan por mes: se eligen «included» cursos de la lista; null, todos. */
export interface PlanOffer {
  id: string;
  title: string;
  summary: string | null;
  price: string;
  included: number | null;
  courses: string[];
}
export interface Catalog {
  /** Las categorías de la institución, en su orden. */
  areas?: { name: string; drawing: string | null; parent?: string | null }[];
  data: CatalogCourse[];
  bundles: CatalogBundle[];
  /** El dato con que el alumno dice qué quiere estudiar. Null: la institución no lo pide. */
  interest?: { name: string; choices: string[]; mine: string | null } | null;
  /** Los cursos de lo que eligió, donde todavía no está. */
  for_you?: string[];
  plans: PlanOffer[];
  /** El plan que ya tiene, o que pidió y falta pagar. */
  subscription: { plan_id: string; active: boolean } | null;
}
export type WebCourse = Omit<
  CatalogCourse,
  'enrolled' | 'order' | 'trial' | 'full' | 'waiting' | 'price' | 'modules'
> & {
  /** Desde cuánto y cuánto en total: el calendario se ve al comprar. */
  modules?: Pick<ModulePlan, 'start' | 'total'> | null;
  /** Quién lo dicta, si se eligió mostrarlo. */
  teachers?: string[];
  /** Null: no tiene, o la institución eligió no mostrarlo. */
  price: string | null;
  /** Hoy se puede comprar y pagar en línea. */
  buy?: boolean;
  access_days?: number | null;
  ends_on?: string | null;
  certificate?: boolean;
  /** Va primero en la página. */
  featured: boolean;
};
export type WebBundle = Omit<CatalogBundle, 'enrolled' | 'order' | 'price'> & {
  price: string | null;
};
/** Un plan en la página pública: su precio también puede ir oculto. */
export type WebPlan = Omit<PlanOffer, 'price'> & { price: string | null };
/** La prueba de nivel de una categoría. `again_on`: desde cuándo se puede repetir. */
export interface LevelState {
  ready: boolean;
  last: { difficulty: Difficulty; at: string } | null;
  again_on: string | null;
}
export interface LevelStep {
  id: string;
  total: number;
  answered: number;
  /** La que toca; null: ya respondió todas. */
  question: ActivityQuestion | null;
  result?: { right: number; difficulty: Difficulty } | null;
}
export interface Quote {
  price: string;
  discount: string;
  total: string;
  /** Solo si se vende por módulos. */
  full?: string;
  start?: string;
  calendar?: PlanPart[];
}
export type Buyers = 'ALL' | 'PEOPLE' | 'COMPANIES';
/** Las cuotas vencen cada tantos días, semanas o meses. */
export type Every = 'DAY' | 'WEEK' | 'MONTH';
/** Qué habilita la siguiente cuota: su fecha, terminar el módulo anterior, o lo que ocurra primero. */
export type DueBy = 'DATE' | 'DONE' | 'FIRST';
export type FirstPart = 'SAME_DAY' | 'NEXT_MONTH' | 'DATE';
/** Lo que decide la institución al vender por módulos. */
export interface ModuleTerms extends Omit<ModulePlan, 'start'> {
  /** Lo que se paga el primer día. */
  start?: string;
  /** Cuándo el curso da un módulo por terminado: al completarlo, o además aprobándolo. */
  finish?: 'DONE' | 'PASS';
  /** Lo que cuesta cada cuota. */
  parts: string[];
  first_part: FirstPart;
  first_part_on: string | null;
  due_day: number | null;
  every?: number;
  every_unit?: Every;
  initial_opens_first: boolean;
  /** Un módulo por cuota, en orden. */
  auto: boolean;
  /** part: el pago que lo abre; null, ninguno. free: de muestra, se abre sin pago. */
  modules: { id: string; title: string; part: number | null; free?: boolean }[];
}
export interface ModuleInput extends Omit<
  ModuleTerms,
  | 'initial'
  | 'parts'
  | 'auto'
  | 'modules'
  | 'calendar'
  | 'total'
  | 'full'
  | 'full_discount'
  | 'start'
  | 'finish'
> {
  initial: string;
  amounts: string[];
  full_discount: number;
  sells_to: Buyers;
  /** Null: un módulo por cuota, en orden. */
  opens: Record<string, number | null> | null;
  /** Los módulos de muestra. */
  samples?: string[];
  listed: boolean;
}
export interface Offer {
  id: string;
  title: string;
  price: string | null;
  parts: number;
  listed: boolean;
  /** Se muestra en la página pública, y va primero. Son del curso, no de su precio. */
  public?: boolean;
  featured?: boolean;
  /** Cuántas secciones se prueban sin pagar. */
  free: number;
  /** Las que tienen algo: al menos una se compra. */
  sections: number;
  /** Cuántas personas lo prueban hoy. */
  trying: number;
  /** Cuántas están en el curso sin una orden de venta. */
  without_order?: number;
  sells_to?: Buyers;
  /** ready: todo lo publicado se abre con algún pago. */
  modules?: (ModulePlan & { ready: boolean; by_date?: PlanPart[] | null }) | null;
}
/** El de un solo curso, con lo que se configura. */
export interface CourseOffer extends Omit<Offer, 'modules'> {
  mode: 'WHOLE' | 'MODULES';
  sells_to: Buyers;
  /** En kínder, primaria y colegio no se cierra un módulo por un pago. */
  may_modules: boolean;
  modules: ModuleTerms | null;
  /** Cuántas cuotas proponer: una por módulo. */
  suggested: number;
  /** Cuántos módulos tiene el curso. */
  count?: number;
}
export interface Bundle {
  id: string;
  title: string;
  summary: string | null;
  price: string;
  parts: number;
  listed: boolean;
  /** Todos sus cursos están publicados. */
  ready: boolean;
  courses: { id: string; title: string }[];
  /** Las categorías que lleva enteras, y los cursos elegidos uno por uno. */
  categories: string[];
  loose: string[];
}
export type BundleInput = Omit<Bundle, 'id' | 'ready' | 'courses' | 'summary' | 'loose'> & {
  summary: string;
  courses: string[];
};
export interface CouponInput {
  code: string;
  percent: string;
  /** Null: vale para todo. */
  courses: string[] | null;
  max_uses: string;
  starts_on: string;
  ends_on: string;
  active: boolean;
}
export interface Coupon extends Omit<CouponInput, 'percent' | 'max_uses'> {
  id: string;
  percent: number;
  max_uses: number;
  used: number;
  expired: boolean;
}
export type Overdue = 'NO_CUT' | 'KEEP_DONE' | 'CLOSE_COURSE';
interface Title {
  id: string;
  title: string;
}
export interface MyPlan {
  title: string;
  price: string;
  included: number | null;
  status: 'PENDING' | 'ACTIVE';
  /** AAAA-MM-DD */
  renews_on: string | null;
  late: boolean;
  /** No se renueva: termina el día de renews_on. */
  cancelling: boolean;
  may_change: boolean;
  courses: Title[];
  options: Title[];
}
export type Plan = Omit<PlanOffer, 'courses'> & {
  listed: boolean;
  /** Sus cursos publicados alcanzan para lo que incluye. */
  ready: boolean;
  courses: Title[];
  /** Las categorías que lleva enteras, y los cursos elegidos uno por uno. */
  categories: string[];
  loose: string[];
  /** Cuántos lo tienen hoy. */
  people: number;
};
export interface PlanInput {
  title: string;
  summary: string;
  price: string;
  included: number | null;
  listed: boolean;
  courses: string[];
  categories: string[];
}
export interface Plans {
  data: Plan[];
  /** Donde nada se corta por una deuda, no hay planes por mes. */
  offered: boolean;
}
export type SubscriptionStatus = 'ACTIVE' | 'ENDED';
export interface Subscription {
  id: string;
  who: string;
  title: string;
  price: string;
  included: number | null;
  status: SubscriptionStatus;
  renews_on: string | null;
  late: boolean;
  cancelling: boolean;
  ended_at: string | null;
  courses: string[];
}
export interface Mine {
  data: MyOrder[];
  plan: MyPlan | null;
  instructions: string | null;
}
export interface Offers {
  categories?: ScopeCategory[];
  data: Offer[];
  bundles: Bundle[];
  overdue: Overdue;
  /** En kinder, primaria y colegio no se corta nada por una deuda. */
  may_pause: boolean;
  instructions: string | null;
}
export interface CompanyInput {
  name: string;
  tax_id: string;
  email: string;
  phone: string;
  phone_country: string;
  contacts: ContactRow[];
}
export interface Company {
  id: string;
  name: string;
  tax_id: string | null;
  email: string | null;
  phone: string | null;
  /** Con su país, solo dígitos. Null: no se sabe de qué país es. */
  phone_full?: string | null;
  /** Con quiénes se habla. El primero es con quien se coordina. */
  contacts: {
    name: string;
    job: string | null;
    email: string | null;
    phone: string | null;
    phone_full?: string | null;
  }[];
}
export type CompanyRow = Company & {
  workers: number;
  /** Lo que falta que pague; null si no debe nada. */
  owed: string | null;
  late: boolean;
};
export interface Worker {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  code: string | null;
  last_seen: string | null;
  /** Null: ya no está en el curso. */
  percent: number | null;
  /** Dejó la empresa: sale de los cobros que faltan. */
  left_on: string | null;
  /** La empresa le dijo que verá su avance. */
  informed?: boolean;
}
/** Un cobro a la empresa por todo su grupo. */
export interface Charge {
  id: string;
  part: number;
  parts: number;
  total: string;
  due_on: string;
  status: 'PENDING' | 'PAID' | 'CANCELLED';
  late: boolean;
  method: ByHand | null;
  reference: string | null;
  paid_at: string | null;
  reason: string | null;
  opens: string[];
  people: { id: string; name: string; amount: string }[];
}
/** Lo que contrató: un curso o un paquete, por un solo monto. */
export interface Deal {
  id: string;
  title: string;
  courses: string[];
  total: string;
  status: 'OPEN' | 'PAID' | 'ANNULLED';
  /** AAAA-MM-DD */
  due_on: string | null;
  late: boolean;
  method: ByHand | null;
  reference: string | null;
  reason: string | null;
  at: string;
  paid_at: string | null;
  workers: Worker[];
  /** Los cobros, si lo contrató por módulos. */
  charges: Charge[] | null;
}
export type OpenCompany = Company & {
  deals: Deal[];
  /** El enlace con el que la empresa mira a su gente. */
  access?: { until: string; open: boolean; seen_at: string | null } | null;
};
export type Enrolled = ImportResult & { enrolled: number };
export interface EnrollInput {
  product_id: string;
  bundle: boolean;
  /** Un cobro por mes para todo el grupo. */
  modules: boolean;
  amount: string;
  due_on: string;
  method: string;
  reference: string;
}
export interface Who {
  file: File | null;
  signed: boolean;
  students: string[];
  informed: boolean;
}

export interface SalesPage {
  data: SaleOrder[];
  waiting: number;
  /** Lo que suma todo lo filtrado, no solo esta página. */
  sum?: { total: string; count: number };
  month: { total: string; count: number };
  /** Cuotas vencidas, y cuántas personas las deben. */
  late: { total: string; count: number };
  meta: { total: number; page: number; pages: number };
}

export type DueFilter = 'LATE' | 'WEEK' | 'DUE' | 'PAID';
/** Una cuota por cobrar, de una persona o de una empresa. */
export interface Due {
  id: string;
  company: boolean;
  /** Null: la debe una empresa. */
  student_id: string | null;
  who: string;
  title: string;
  kind: Order['kind'] | 'COMPANY';
  part: number;
  parts: number;
  total: string;
  /** Null: toca cuando termine el módulo anterior. */
  due_on: string | null;
  status: 'PENDING' | 'REVIEW' | 'PAID';
  late_days: number;
  paid_at: string | null;
  /** Hoy ya se le recordó. */
  reminded: boolean;
  can_drop: boolean;
}
export interface DuesPage {
  data: Due[];
  /** Lo que suma todo lo filtrado, no solo esta página. */
  sum?: { total: string; count: number };
  numbers: { late: string; due: string; owing: number };
  rule: Overdue;
  meta: SalesPage['meta'];
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

/** La lista va como archivo, así que todo viaja en un formulario. */
function workersForm(
  { file, signed, students, informed }: Who,
  more: Partial<EnrollInput> & { catch_up?: boolean } = {},
): FormData {
  const body = new FormData();
  if (file) body.set('file', file);
  if (signed) body.set('signed', '1');
  if (informed) body.set('informed', '1');
  students.forEach((id) => body.append('students[]', id));
  for (const [key, value] of Object.entries(more))
    body.set(key, typeof value === 'boolean' ? (value ? '1' : '0') : value);
  return body;
}

export const companies = {
  list: (q: string, page: number, signal: AbortSignal, sort = 'name', down = false) =>
    request<{ data: CompanyRow[]; meta: SalesPage['meta'] }>(
      'GET',
      `/sales/companies?${new URLSearchParams({ q, page: String(page), sort, ...(down && { down: '1' }) }).toString()}`,
      { signal },
    ),
  open: (id: string, signal: AbortSignal) =>
    request<Data<OpenCompany>>('GET', `/sales/companies/${id}`, { signal }).then(data),
  save: (id: string | null, body: CompanyInput) =>
    request<Data<OpenCompany>>(id ? 'PUT' : 'POST', `/sales/companies${id ? `/${id}` : ''}`, {
      body,
    }).then(data),
  remove: (id: string) => request<null>('DELETE', `/sales/companies/${id}`),
  sendAccess: (id: string) =>
    request<Data<OpenCompany>>('POST', `/sales/companies/${id}/access`).then(data),
  closeAccess: (id: string) =>
    request<Data<OpenCompany>>('DELETE', `/sales/companies/${id}/access`).then(data),
  informed: (id: string, deal: string) =>
    request<Data<OpenCompany>>('PUT', `/sales/companies/${id}/deals/${deal}/informed`).then(data),
  enroll: (id: string, terms: EnrollInput, who: Who) =>
    request<Data<OpenCompany> & { result: Enrolled }>('POST', `/sales/companies/${id}/deals`, {
      body: workersForm(who, terms),
    }),
  /** catchUp: paga también lo que el grupo ya pagó. */
  add: (id: string, deal: string, who: Who, catchUp: boolean) =>
    request<Data<OpenCompany> & { result: Enrolled }>(
      'POST',
      `/sales/companies/${id}/deals/${deal}/workers`,
      { body: workersForm(who, { catch_up: catchUp }) },
    ),
  take: (id: string, deal: string, student: string) =>
    request<Data<OpenCompany>>(
      'DELETE',
      `/sales/companies/${id}/deals/${deal}/workers/${student}`,
    ).then(data),
  pay: (id: string, deal: string, body: { method: string; reference: string }) =>
    request<Data<OpenCompany>>('POST', `/sales/companies/${id}/deals/${deal}/pay`, { body }).then(
      data,
    ),
  annul: (id: string, deal: string, reason: string) =>
    request<Data<OpenCompany>>('POST', `/sales/companies/${id}/deals/${deal}/annul`, {
      body: { reason },
    }).then(data),
};

export const plans = {
  all: (signal: AbortSignal) => request<Plans>('GET', '/sales/plans', { signal }),
  save: (id: string | null, body: PlanInput) =>
    request<Plans>(id ? 'PUT' : 'POST', `/sales/plans${id ? `/${id}` : ''}`, { body }),
  register: (id: string, body: { student_id: string; method: string; reference: string }) =>
    request<Plans>('POST', `/sales/plans/${id}/people`, { body }),
  people: (status: SubscriptionStatus, q: string, page: number, signal: AbortSignal) =>
    request<{ data: Subscription[]; meta: SalesPage['meta'] }>(
      'GET',
      `/sales/subscriptions?${new URLSearchParams({ status, q, page: String(page) }).toString()}`,
      { signal },
    ),
  cancel: (id: string) => request<null>('POST', `/sales/subscriptions/${id}/cancel`),
  resume: (id: string) => request<null>('POST', `/sales/subscriptions/${id}/resume`),
};

export const levelTest = {
  state: (category: string, signal: AbortSignal) =>
    request<Data<LevelState>>('GET', `/catalog/level?category=${encodeURIComponent(category)}`, {
      signal,
    }).then(data),
  start: (category: string) =>
    request<Data<LevelStep>>('POST', '/catalog/level', { body: { category } }).then(data),
  answer: (id: string, question: string, key: string, response: unknown) =>
    request<Data<LevelStep>>('POST', `/catalog/level/${id}/questions/${question}`, {
      body: { key, response },
    }).then(data),
};

export const shop = {
  catalog: (signal: AbortSignal) => request<Catalog>('GET', '/catalog', { signal }),
  chooseInterest: (choice: string | null) =>
    request<Catalog>('PUT', '/catalog/interest', { body: { choice } }),
  quote: (id: string, bundle: boolean, coupon: string) =>
    request<Data<Quote>>('POST', '/catalog/quote', { body: { id, bundle, coupon } }).then(data),
  buy: (id: string, bundle: boolean, how: { parts: number; coupon: string }) =>
    request<Data<Order>>('POST', `/catalog/${bundle ? 'bundles/' : ''}${id}`, {
      body: how,
    }).then(data),
  subscribe: (plan: string) => request<Data<Order>>('POST', `/catalog/plans/${plan}`).then(data),
  choose: (course_id: string, instead: string | null) =>
    request<Mine>('POST', '/plan/courses', { body: { course_id, instead } }),
  cancelPlan: () => request<Mine>('POST', '/plan/cancel'),
  resumePlan: () => request<Mine>('POST', '/plan/resume'),
  wait: (id: string) => request<Catalog>('POST', `/catalog/${id}/wait`),
  leaveWait: (id: string) => request<undefined>('DELETE', `/learn/courses/${id}/wait`),
  tryOut: (id: string) => request<null>('POST', `/catalog/${id}/trial`),
  mine: (signal: AbortSignal) => request<Mine>('GET', '/purchases', { signal }),
  report: (id: string, method: Method, reference: string, parts: number, receipt: string | null) =>
    request<Mine>('POST', `/purchases/${id}/payment`, {
      body: { method, reference, ...(parts > 1 ? { parts } : {}), ...(receipt && { receipt }) },
    }),
  receipt: (file: File) => {
    const body = new FormData();
    body.set('file', file);
    return request<Data<{ id: string; name: string }>>('POST', '/purchases/receipts', {
      body,
    }).then(data);
  },
  cancel: (id: string) => request<Mine>('POST', `/purchases/${id}/cancel`),
  /** parts: cuántas cuotas seguidas se pagan en una sola operación. */
  payForm: (id: string, parts: number, signal: AbortSignal) =>
    request<Data<PayForm>>('GET', `/purchases/${id}/online?parts=${String(parts)}`, {
      signal,
    }).then(data),
  pay: (id: string, body: PaySource, parts: number) =>
    request<Data<PayResult>>('POST', `/purchases/${id}/online`, {
      body: { ...body, ...(parts > 1 ? { parts } : {}) },
    }).then(data),
  /** A dónde ir a pagar, y cómo quedó al volver. */
  leave: (id: string, parts: number) =>
    request<Data<{ url: string }>>('POST', `/purchases/${id}/online/leave`, {
      body: { parts },
    }).then((r) => r.data.url),
  back: (id: string) => request<Data<PayResult>>('POST', `/purchases/${id}/online/back`).then(data),
};

/** Lo cobrado en un periodo, en soles. */
export interface Takings {
  income: {
    now: number;
    before: number;
    series: { from: string; now: number; before: number }[];
  };
  waiting: number;
  late: { orders: number; amount: number };
  methods: { method: Method; amount: number }[];
  products: { title: string; sales: number }[];
  subscribers: {
    paying: number;
    monthly: number;
    late: number;
    plans: { title: string; people: number }[];
  };
}

export const sales = {
  summary: (days: number, signal: AbortSignal) =>
    request<Data<Takings>>('GET', `/sales/summary?days=${String(days)}`, { signal }).then(data),
  /** Entre qué se puede filtrar. */
  filters: (signal: AbortSignal) =>
    request<
      Data<{ courses: { id: string; title: string }[]; people: { id: string; name: string }[] }>
    >('GET', '/sales/filters', { signal }).then(data),
  list: (wanted: string, signal: AbortSignal) =>
    request<SalesPage>('GET', `/sales?${wanted}`, { signal }),
  register: (body: {
    student_id: string;
    product_id: string;
    bundle: boolean;
    parts: number;
    amount: string;
    method: string;
    reference: string;
    /** Por módulos: cuántos pagos se cobraron ya, contando el inicial. */
    modules?: boolean;
    paid?: number;
  }) => request<Data<SaleOrder>>('POST', '/sales', { body }).then(data),
  confirm: (id: string, how: { method: string; reference: string } | null) =>
    request<Data<SaleOrder>>('POST', `/sales/${id}/confirm`, { body: how ?? {} }).then(data),
  reject: (id: string, reason: string) =>
    request<Data<SaleOrder>>('POST', `/sales/${id}/reject`, { body: { reason } }).then(data),
  annul: (id: string, reason: string) =>
    request<Data<SaleOrder>>('POST', `/sales/${id}/annul`, { body: { reason } }).then(data),
  offers: (signal: AbortSignal) => request<Offers>('GET', '/sales/offers', { signal }),
  /** El comprobante que adjunta quien matricula o registra un pago. */
  receipt: (file: File) => {
    const body = new FormData();
    body.append('file', file);
    return request<Data<{ id: string }>>('POST', '/sales/receipts', { body }).then(data);
  },
  offer: (courseId: string, signal: AbortSignal) =>
    request<Data<CourseOffer>>('GET', `/sales/offers/${courseId}`, { signal }).then(data),
  modules: (courseId: string, body: ModuleInput) =>
    request<Data<CourseOffer>>('PUT', `/sales/offers/${courseId}/modules`, { body }).then(data),
  /** Lo mismo, creando los módulos que falten (`create`) o quitando los que se acaban de crear (`undo`). */
  build: (courseId: string, body: ModuleInput & { create?: boolean; undo?: string[] }) =>
    request<{ data: CourseOffer; created?: string[]; kept?: number }>(
      'PUT',
      `/sales/offers/${courseId}/modules`,
      { body },
    ),
  /** Cómo quedaría, sin guardar nada. Los módulos de `created` todavía no existen. */
  preview: (courseId: string, body: ModuleInput & { create?: boolean }, signal: AbortSignal) =>
    request<{ data: CourseOffer; created?: string[] }>('PUT', `/sales/offers/${courseId}/modules`, {
      body: { ...body, preview: true },
      signal,
    }),
  dues: (wanted: string, signal: AbortSignal) =>
    request<DuesPage>('GET', `/sales/receivables?${wanted}`, { signal }),
  collect: (due: string, body: { method: string; reference: string }) =>
    request<null>('POST', `/sales/receivables/${due}/pay`, { body }),
  remind: (due: string) => request<null>('POST', `/sales/receivables/${due}/remind`),
  move: (due: string, body: { due_on: string; reason: string }) =>
    request<null>('POST', `/sales/receivables/${due}/move`, { body }),
  drop: (due: string, reason: string) =>
    request<null>('POST', `/sales/receivables/${due}/drop`, { body: { reason } }),
  price: (
    courseId: string,
    body: {
      price: string;
      parts: number;
      listed: boolean;
      free: number;
      public?: boolean;
      featured?: boolean;
    },
  ) => request<Offers>('PUT', `/sales/offers/${courseId}`, { body }),
  overdue: (overdue: Overdue) => request<Offers>('PUT', '/sales/overdue', { body: { overdue } }),
  bundle: (id: string | null, body: BundleInput) =>
    request<Offers>(id ? 'PUT' : 'POST', `/sales/bundles${id ? `/${id}` : ''}`, { body }),
  coupons: (signal: AbortSignal) =>
    request<Data<Coupon[]>>('GET', '/sales/coupons', { signal }).then(data),
  coupon: (id: string | null, body: CouponInput) =>
    request<Data<Coupon[]>>(id ? 'PUT' : 'POST', `/sales/coupons${id ? `/${id}` : ''}`, {
      body,
    }).then(data),
  online: (signal: AbortSignal) =>
    request<Data<Connection | null>>('GET', '/sales/online', { signal }),
  connect: (body: { provider?: string; public_key?: string; secret_key: string }) =>
    request<Data<Connection | null>>('PUT', '/sales/online', { body }),
  disconnect: () => request<Data<Connection | null>>('DELETE', '/sales/online'),
  testPay: (body: PaySource) =>
    request<Data<PayResult>>('POST', '/sales/online/test', { body }).then(data),
  explain: (instructions: string) =>
    request<Offers>('PUT', '/sales/instructions', { body: { instructions } }),
};

export { money } from '../money';

/** Cuánto es cada cuota: lo que sobra va en la última, como lo reparte el servidor. */
export function eachPart(total: string, parts: number): [each: string, last: string] {
  const cents = Math.round(Number(total) * 100);
  const each = Math.floor(cents / parts);
  return [(each / 100).toFixed(2), ((cents - each * (parts - 1)) / 100).toFixed(2)];
}

/** Lo que se compró, dicho corto. */
export const nameOf = (order: Order) =>
  order.bundle ?? order.items.map((item) => item.title).join(', ');
