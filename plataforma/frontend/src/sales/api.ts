import type { Scene } from '../questions/board/draft';
import { request } from '../http';

export type OrderStatus = 'PENDING' | 'REVIEW' | 'PAID' | 'CANCELLED' | 'REFUNDED';
export type Method = 'YAPE' | 'PLIN' | 'TRANSFER' | 'DEPOSIT' | 'CASH' | 'CARD';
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
  reason: string | null;
  at: string;
  paid_at: string | null;
  bundle: string | null;
  coupon: string | null;
  discount: string;
  /** Las cuotas de una misma compra. */
  plan_id: string | null;
  part: number;
  parts: number;
  /** AAAA-MM-DD */
  due_on: string | null;
  late: boolean;
  items: { course_id: string | null; title: string; price: string }[];
}
export type SaleOrder = Order & { who: string };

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
export interface CatalogCourse extends ForSale {
  cover: Scene | null;
  sections: { title: string; items: number }[];
}
export interface CatalogBundle extends ForSale {
  courses: string[];
}
export interface Catalog {
  data: CatalogCourse[];
  bundles: CatalogBundle[];
}
export type WebCourse = Omit<CatalogCourse, 'enrolled' | 'order'>;
export type WebBundle = Omit<CatalogBundle, 'enrolled' | 'order'>;
/** Lo que ve quien abre la página de cursos sin cuenta. */
export interface Web {
  intro: string | null;
  whatsapp: string | null;
  courses: WebCourse[];
  bundles: WebBundle[];
}
export interface WebSetup {
  open: boolean;
  intro: string | null;
  whatsapp: string | null;
}
export interface Quote {
  price: string;
  discount: string;
  total: string;
}
export interface Offer {
  id: string;
  title: string;
  price: string | null;
  parts: number;
  listed: boolean;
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
}
export type BundleInput = Omit<Bundle, 'id' | 'ready' | 'courses' | 'summary'> & {
  summary: string;
  courses: string[];
};
export interface CouponInput {
  code: string;
  percent: string;
  course_id: string;
  max_uses: string;
  starts_on: string;
  ends_on: string;
  active: boolean;
}
export interface Coupon extends Omit<CouponInput, 'percent' | 'course_id' | 'max_uses'> {
  id: string;
  percent: number;
  course_id: string | null;
  max_uses: number;
  used: number;
  expired: boolean;
}
export type Overdue = 'NO_CUT' | 'KEEP_DONE' | 'CLOSE_COURSE';
export interface Mine {
  data: Order[];
  instructions: string | null;
}
export interface Offers {
  data: Offer[];
  bundles: Bundle[];
  overdue: Overdue;
  /** En kinder, primaria y colegio no se corta nada por una deuda. */
  may_pause: boolean;
  instructions: string | null;
}
export interface SalesPage {
  data: SaleOrder[];
  waiting: number;
  month: { total: string; count: number };
  /** Cuotas vencidas, y cuántas personas las deben. */
  late: { total: string; count: number };
  meta: { total: number; page: number; pages: number };
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

export const shop = {
  web: (signal: AbortSignal) => request<Data<Web>>('GET', '/web', { signal }).then(data),
  catalog: (signal: AbortSignal) => request<Catalog>('GET', '/catalog', { signal }),
  quote: (id: string, bundle: boolean, coupon: string) =>
    request<Data<Quote>>('POST', '/catalog/quote', { body: { id, bundle, coupon } }).then(data),
  buy: (id: string, bundle: boolean, how: { parts: number; coupon: string }) =>
    request<Data<Order>>('POST', `/catalog/${bundle ? 'bundles/' : ''}${id}`, {
      body: how,
    }).then(data),
  mine: (signal: AbortSignal) => request<Mine>('GET', '/purchases', { signal }),
  report: (id: string, method: Method, reference: string) =>
    request<Mine>('POST', `/purchases/${id}/payment`, { body: { method, reference } }),
  cancel: (id: string) => request<Mine>('POST', `/purchases/${id}/cancel`),
};

export const sales = {
  list: (status: Filter, q: string, page: number, signal: AbortSignal) =>
    request<SalesPage>(
      'GET',
      `/sales?${new URLSearchParams({ status, q, page: String(page) }).toString()}`,
      { signal },
    ),
  register: (body: {
    student_id: string;
    product_id: string;
    bundle: boolean;
    parts: number;
    amount: string;
    method: string;
    reference: string;
  }) => request<Data<SaleOrder>>('POST', '/sales', { body }).then(data),
  confirm: (id: string, how: { method: string; reference: string } | null) =>
    request<Data<SaleOrder>>('POST', `/sales/${id}/confirm`, { body: how ?? {} }).then(data),
  reject: (id: string, reason: string) =>
    request<Data<SaleOrder>>('POST', `/sales/${id}/reject`, { body: { reason } }).then(data),
  annul: (id: string, reason: string) =>
    request<Data<SaleOrder>>('POST', `/sales/${id}/annul`, { body: { reason } }).then(data),
  offers: (signal: AbortSignal) => request<Offers>('GET', '/sales/offers', { signal }),
  price: (courseId: string, body: { price: string; parts: number; listed: boolean }) =>
    request<Offers>('PUT', `/sales/offers/${courseId}`, { body }),
  web: (signal: AbortSignal) => request<Data<WebSetup>>('GET', '/sales/web', { signal }).then(data),
  openWeb: (body: { open: boolean; intro: string; whatsapp: string }) =>
    request<Data<WebSetup>>('PUT', '/sales/web', { body }).then(data),
  overdue: (overdue: Overdue) => request<Offers>('PUT', '/sales/overdue', { body: { overdue } }),
  bundle: (id: string | null, body: BundleInput) =>
    request<Offers>(id ? 'PUT' : 'POST', `/sales/bundles${id ? `/${id}` : ''}`, { body }),
  coupons: (signal: AbortSignal) =>
    request<Data<Coupon[]>>('GET', '/sales/coupons', { signal }).then(data),
  coupon: (id: string | null, body: CouponInput) =>
    request<Data<Coupon[]>>(id ? 'PUT' : 'POST', `/sales/coupons${id ? `/${id}` : ''}`, {
      body,
    }).then(data),
  explain: (instructions: string) =>
    request<Offers>('PUT', '/sales/instructions', { body: { instructions } }),
};

const soles = new Intl.NumberFormat('es-PE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
/** «S/ 1,250.00», sin que se parta en dos líneas. */
export const money = (amount: string) => `S/\u00a0${soles.format(Number(amount))}`;

/** Cuánto es cada cuota: lo que sobra va en la última, como lo reparte el servidor. */
export function eachPart(total: string, parts: number): [each: string, last: string] {
  const cents = Math.round(Number(total) * 100);
  const each = Math.floor(cents / parts);
  return [(each / 100).toFixed(2), ((cents - each * (parts - 1)) / 100).toFixed(2)];
}

/** Lo que se compró, dicho corto. */
export const nameOf = (order: Order) =>
  order.bundle ?? order.items.map((item) => item.title).join(', ');
