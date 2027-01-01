import type { Tariff } from '../ai/api';
import type { Method } from '../billing/api';
import { request } from '../http';

export interface PackInput {
  id: string | null;
  credits: number | string;
  price: number | string;
  valid_months: number;
}
export interface Purchase {
  id: string;
  client: string;
  credits: number;
  amount: number;
  status: 'PENDING' | 'PAID' | 'REJECTED' | 'REFUNDED';
  method: Method | null;
  reference: string | null;
  note: string | null;
  created_at: string;
  paid_at: string | null;
  /** Lo que queda de esa compra. */
  remaining: number | null;
}
export interface CreditClient {
  id: string;
  name: string;
  balance: number;
  used: number;
  usd: number;
}
export interface CreditSetup {
  packs: PackInput[];
  tariffs: Tariff;
  plan_valid_months: number;
  daily_usd: number | string;
  daily_free_usd: number | string;
  /** Lo que cuesta guardar un GB al mes. Null: no se calcula. */
  storage_gb_usd: number | string | null;
}
export interface CreditDesk {
  /** El servidor tiene la llave del proveedor. */
  ready: boolean;
  packs: PackInput[];
  tariffs: Tariff;
  config: Omit<CreditSetup, 'packs' | 'tariffs'>;
  today_usd: number;
  today_free_usd: number;
  month_usd: number;
  month_credits: number;
  purchases: Purchase[];
  /** Cuántas hay, aunque lleguen las últimas. */
  purchases_total?: number;
  clients: CreditClient[];
}

const at = '/platform/credits';
const only = ({ data }: { data: CreditDesk }) => data;
const post = (path: string, body: unknown) =>
  request<{ data: CreditDesk }>('POST', `${at}${path}`, { body }).then(only);

export const creditsApi = {
  show: (signal: AbortSignal) => request<{ data: CreditDesk }>('GET', at, { signal }).then(only),
  save: (body: CreditSetup) => request<{ data: CreditDesk }>('PUT', at, { body }).then(only),
  confirm: (id: string, method: Method, reference: string) =>
    post(`/purchases/${id}/confirm`, { method, reference }),
  reject: (id: string, note: string) => post(`/purchases/${id}/reject`, { note }),
  refund: (id: string, note: string) => post(`/purchases/${id}/refund`, { note }),
  gift: (client_id: string, credits: string, reason: string) =>
    post('/gifts', { client_id, credits, reason }),
};
