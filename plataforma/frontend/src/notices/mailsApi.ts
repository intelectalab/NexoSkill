import { request } from '../http';

/** Un correo que sale solo. */
export interface AutomaticMail {
  kind: string;
  name: string;
  when: string;
  on: boolean;
  /** El de bienvenida lleva el enlace para entrar: no se apaga. */
  can_stop: boolean;
  subject: string;
  body: string;
  /** El texto de fábrica. */
  usual: { subject: string; body: string };
  /** Los datos que puede llevar, sin llaves. */
  variables: string[];
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

export const mails = {
  list: (signal: AbortSignal) =>
    request<Data<AutomaticMail[]>>('GET', '/automatic-mails', { signal }).then(data),
  write: (kind: string, body: { subject: string; body: string }) =>
    request<Data<AutomaticMail[]>>('PUT', `/automatic-mails/${kind}`, { body }).then(data),
  turn: (kind: string, on: boolean) =>
    request<Data<AutomaticMail[]>>('PUT', `/automatic-mails/${kind}/state`, { body: { on } }).then(
      data,
    ),
};
