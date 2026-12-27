import { request } from '../http';

export interface PlanCouponInput {
  code: string;
  percent: string;
  max_uses: string;
  starts_on: string;
  ends_on: string;
  active: boolean;
}
export interface PlanCoupon {
  id: string;
  code: string;
  percent: number;
  max_uses: number;
  used: number;
  starts_on: string;
  ends_on: string;
  active: boolean;
  state: 'OFF' | 'EXPIRED' | 'USED_UP' | 'WAITING' | 'LIVE';
}
export interface NewsInput {
  title: string;
  body: string;
  visible: boolean;
}
export interface NewsItem extends NewsInput {
  id: string;
  at: string;
}

const list =
  <T>(path: string) =>
  (signal: AbortSignal) =>
    request<{ data: T[] }>('GET', `/platform/${path}`, { signal }).then(({ data }) => data);
const save =
  <I, T>(path: string) =>
  (id: string | null, body: I) =>
    request<{ data: T[] }>(id ? 'PUT' : 'POST', `/platform/${path}${id ? `/${id}` : ''}`, {
      body,
    }).then(({ data }) => data);

export const offersApi = {
  coupons: list<PlanCoupon>('plan-coupons'),
  saveCoupon: save<PlanCouponInput, PlanCoupon>('plan-coupons'),
  news: list<NewsItem>('news'),
  saveNews: save<NewsInput, NewsItem>('news'),
  removeNews: (id: string) =>
    request<{ data: NewsItem[] }>('DELETE', `/platform/news/${id}`).then(({ data }) => data),
};
