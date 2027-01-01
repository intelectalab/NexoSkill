import { request } from '../../http';
import { listed } from '../../ui/listed';

export interface Turn {
  id: string;
  /** SUPPORT y BLOCKED se contestan sin la IA. */
  state: 'WAITING' | 'DONE' | 'FAILED' | 'BLOCKED' | 'SUPPORT';
  asked: string;
  text: string | null;
  /** Las preguntas que propone preparar, para quien enseña. */
  questions: { topic: string; level: number; count: number } | null;
}
export type StudentState =
  { open: false } | { open: true; exam: boolean; left: number; limit: number; turns: Turn[] };
/** `cost`: créditos por respuesta. */
export type StaffState = { open: false } | { open: true; cost: number; turns: Turn[] };

export interface ChatApi<S> {
  open: (course: string, signal?: AbortSignal) => Promise<S>;
  /** La misma `key` dos veces es el mismo mensaje. */
  ask: (course: string, key: string, message: string) => Promise<Turn>;
  forget: (course: string) => Promise<undefined>;
}
interface Data<T> {
  data: T;
}
const only = <T>({ data }: Data<T>) => data;
const at = <S>(path: string): ChatApi<S> => ({
  open: (course, signal) =>
    request<Data<S>>('GET', `${path}/${course}`, signal ? { signal } : {}).then(only),
  ask: (course, key, message) =>
    request<Data<Turn>>('POST', `${path}/${course}`, { body: { key, message } }).then(only),
  forget: (course) => request<undefined>('DELETE', `${path}/${course}`),
});
export const studentChat = at<StudentState>('/ai/tutor/chat');
export const staffChat = at<StaffState>('/ai/staff-chat');

export interface WordList {
  course_id: string | null;
  category_id: string | null;
  words: string[];
}
export interface LimitsForm {
  student_rules: string;
  lists: WordList[];
  risk: string[];
  support: string;
  /** Vacío: a la administración. */
  alert_to: string[];
}
export interface Limits extends LimitsForm {
  chat_on: boolean;
  staff: { id: string; name: string }[];
  courses: { id: string; title: string }[];
  categories: { id: string; name: string }[];
}
export interface Alert {
  id: string;
  student: string;
  course: string | null;
  at: string;
  told: string[];
}
export const limits = {
  show: (signal?: AbortSignal) =>
    request<Data<Limits>>('GET', '/ai/limits', signal ? { signal } : {}).then(only),
  save: (body: LimitsForm) => request<Data<Limits>>('PUT', '/ai/limits', { body }).then(only),
  chat: (on: boolean) =>
    request<Data<Limits>>('PUT', '/ai/limits/chat', { body: { on } }).then(only),
  alerts: (signal?: AbortSignal) =>
    request<Data<Alert[]> & { total?: number }>('GET', '/ai/alerts', signal ? { signal } : {}).then(
      listed,
    ),
};
