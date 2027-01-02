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

/** Qué se recuerda y cuántas horas antes. */
export interface Reminders {
  hours: number[];
  due: boolean;
  path: boolean;
  teacher: boolean;
  week: boolean;
}

/** Qué se le avisa a la familia de la asistencia. */
export interface AttendanceNews {
  arrival: boolean;
  absence: boolean;
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

export const reminders = {
  get: (signal: AbortSignal) =>
    request<Data<Reminders>>('GET', '/reminders', { signal }).then(data),
  save: (body: Reminders) => request<Data<Reminders>>('PUT', '/reminders', { body }).then(data),
  course: (id: string, signal: AbortSignal) =>
    request<Data<CourseReminders>>('GET', `/courses/${id}/reminders`, { signal }).then(data),
  turn: (id: string, on: boolean) =>
    request<Data<CourseReminders>>('PUT', `/courses/${id}/reminders`, { body: { on } }).then(data),
};
/** «institution»: si la institución los tiene encendidos. */
export interface CourseReminders {
  on: boolean;
  institution: boolean;
}

export const attendanceNews = {
  get: (signal: AbortSignal) =>
    request<Data<AttendanceNews>>('GET', '/attendance-news', { signal }).then(data),
  save: (body: AttendanceNews) =>
    request<Data<AttendanceNews>>('PUT', '/attendance-news', { body }).then(data),
};

export const mails = {
  list: (signal: AbortSignal) =>
    request<Data<AutomaticMail[]>>('GET', '/automatic-mails', { signal }).then(data),
  write: (kind: string, body: { subject: string; body: string }) =>
    request<Data<AutomaticMail[]>>('PUT', `/automatic-mails/${kind}`, { body }).then(data),
  /** Tal como llega, con datos de muestra. `home`: la dirección con que van sus imágenes. */
  preview: (kind: string, body: { subject: string; body: string }, signal: AbortSignal) =>
    request<Data<{ subject: string; html: string; home: string }>>(
      'POST',
      `/automatic-mails/${kind}/preview`,
      { body, signal },
    ).then(data),
  test: (kind: string, body: { subject: string; body: string }) =>
    request<Data<{ email: string }>>('POST', `/automatic-mails/${kind}/test`, { body }).then(data),
  turn: (kind: string, on: boolean) =>
    request<Data<AutomaticMail[]>>('PUT', `/automatic-mails/${kind}/state`, { body: { on } }).then(
      data,
    ),
};
