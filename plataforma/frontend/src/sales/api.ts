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
  items: { course_id: string | null; title: string; price: string }[];
}
export type SaleOrder = Order & { who: string };

export interface CatalogCourse {
  id: string;
  title: string;
  summary: string | null;
  cover: Scene | null;
  sections: { title: string; items: number }[];
  price: string;
  enrolled: boolean;
  order: { id: string; status: 'PENDING' | 'REVIEW' } | null;
}
export interface Offer {
  id: string;
  title: string;
  price: string | null;
  listed: boolean;
}
export interface Mine {
  data: Order[];
  instructions: string | null;
}
export interface Offers {
  data: Offer[];
  instructions: string | null;
}
export interface SalesPage {
  data: SaleOrder[];
  waiting: number;
  month: { total: string; count: number };
  meta: { total: number; page: number; pages: number };
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

export const shop = {
  catalog: (signal: AbortSignal) =>
    request<Data<CatalogCourse[]>>('GET', '/catalog', { signal }).then(data),
  buy: (courseId: string) => request<Data<Order>>('POST', `/catalog/${courseId}`).then(data),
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
    course_id: string;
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
  price: (courseId: string, price: string, listed: boolean) =>
    request<Offers>('PUT', `/sales/offers/${courseId}`, { body: { price, listed } }),
  explain: (instructions: string) =>
    request<Offers>('PUT', '/sales/instructions', { body: { instructions } }),
};

const soles = new Intl.NumberFormat('es-PE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
/** «S/ 1,250.00», sin que se parta en dos líneas. */
export const money = (amount: string) => `S/\u00a0${soles.format(Number(amount))}`;
