import { request } from '../http';
import type { MaterialDraft, MaterialOrder } from '../courses/materials';
import type { ReadyQuestion } from '../questions/api';

export type Tariff = Record<'QUESTION' | 'SHORT' | 'MEDIUM' | 'LONG' | 'OUTLINE', number>;
export interface Lot {
  source: 'PURCHASE' | 'PLAN' | 'WELCOME' | 'GIFT';
  remaining: number;
  expires_at: string;
}
export interface Credits {
  open: true;
  balance: number;
  lots: Lot[];
  tariff: Tariff;
  /** Este mes: los de todos para la administración; para un docente, los suyos. */
  used: number;
  /** Lo que trae su plan cada mes. */
  monthly: number | null;
  low_balance: number;
  /** Al mes, por docente. 0 es sin límite. */
  teacher_limit: number;
  /** Ya pidió más y no le contestan. */
  asked: boolean;
  /** Solo para la administración. */
  people?: { name: string; used: number }[];
  requests?: { id: string; name: string; needed: number | null; created_at: string }[];
  movements: { at: string; detail: string; who: string; credits: number }[];
}
/** Sin la llave del proveedor no hay nada que mostrar. */
export type MaybeCredits = Credits | { open: false };

export interface QuestionOrder {
  bank_id: string;
  topic_id: string | null;
  topic: string;
  level: number;
  count: number;
  kinds: string[];
  material: string;
}
export type Written = ReadyQuestion & {
  /** Por qué conviene mirarla dos veces. */
  doubt: string | null;
};
export interface Job {
  id: string;
  done: boolean;
  charged: number | null;
  problem: string | null;
  questions: Written[];
  discarded: { number: number; name: string; message: string }[];
  /** Una segunda llamada las resolvió sin ver la respuesta. */
  checked: boolean;
  /** El borrador, si lo pedido era un material. */
  material?: MaterialDraft | null;
  /** Un examen leído, en el formato fácil. */
  exam?: Exam | null;
}
export interface Exam {
  text: string;
  count: number;
  /** Cuántas necesitan un dibujo que no se copió. */
  figures: number;
  more: boolean;
  people: boolean;
  images: boolean;
}
export interface SavedQuestion {
  id: string;
  kind: string;
  stem: string;
  /** Las de matemáticas quedan en borrador hasta que alguien las revise. */
  published?: boolean;
}

interface Data<T> {
  data: T;
}
const only = <T>({ data }: Data<T>) => data;

export const ai = {
  credits: (signal?: AbortSignal) =>
    request<Data<MaybeCredits>>('GET', '/ai/credits', signal ? { signal } : {}).then(only),
  askForMore: (needed: number | null) =>
    request<undefined>('POST', '/ai/credits/requests', { body: { needed } }),
  answer: (id: string) =>
    request<Data<MaybeCredits>>('POST', `/ai/credits/requests/${id}/answer`).then(only),
  configure: (low_balance: number, teacher_limit: number) =>
    request<Data<MaybeCredits>>('PUT', '/ai/credits/settings', {
      body: { low_balance, teacher_limit },
    }).then(only),
  /** La misma `key` dos veces es el mismo pedido: no se cobra otra vez. */
  write: (key: string, order: QuestionOrder) =>
    request<Data<{ id: string }>>('POST', '/ai/questions', { body: { key, ...order } }).then(only),
  /** `drawings`: los dibujos entre los que puede elegir uno. */
  material: (
    key: string,
    course_id: string,
    order: MaterialOrder,
    drawings?: Record<string, string>,
  ) =>
    request<Data<{ id: string }>>('POST', '/ai/materials', {
      body: {
        key,
        course_id,
        kind: order.kind,
        topic: order.topic,
        audience: order.reader,
        length: order.length,
        material: order.source,
        ...(drawings && { drawings }),
      },
    }).then(only),
  read: (key: string, bank_id: string, file: File, most: number, signal: AbortSignal) => {
    const body = new FormData();
    body.set('key', key);
    body.set('bank_id', bank_id);
    body.set('most', String(most));
    body.set('file', file);
    return request<Data<{ id: string }>>('POST', '/ai/read', { body, signal }).then(only);
  },
  job: (id: string, signal: AbortSignal) =>
    request<Data<Job>>('GET', `/ai/jobs/${id}`, { signal }).then(only),
  keep: (id: string, numbers: number[]) =>
    request<Data<{ questions: SavedQuestion[] }>>('POST', `/ai/jobs/${id}/questions`, {
      body: { numbers },
    }).then(({ data }) => data.questions),
};

export interface Pack {
  id: string;
  credits: number;
  price: number;
  valid_months: number;
}
export interface Shop {
  packs: Pack[];
  /** Cuántos créditos cuesta una pregunta. */
  question: number;
  balance: number;
  purchases: {
    id: string;
    credits: number;
    amount: number;
    status: 'PENDING' | 'PAID' | 'REJECTED' | 'REFUNDED';
    created_at: string;
    paid_at: string | null;
    note: string | null;
  }[];
}
const shopAt = (path: string) => ({
  show: (signal: AbortSignal) => request<Data<Shop>>('GET', path, { signal }).then(only),
  buy: (pack_id: string) => request<Data<Shop>>('POST', path, { body: { pack_id } }).then(only),
});
export const shop = shopAt('/institution/credits');
/** En la cuenta personal de un docente los compra su dueño. */
export const teacherShop = shopAt('/teacher/credits');
