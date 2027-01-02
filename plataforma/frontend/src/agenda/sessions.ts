import { request } from '../http';
import type { CourseAttendance } from './api';

/** Quién marca: el docente, el carné, el alumno con un botón, el alumno con el código del salón, o entrar a la clase en vivo. */
export type SessionMode = 'TEACHER' | 'CARNET' | 'OPEN' | 'ROOM' | 'LIVE';
/** Las horas son «19:00», en la zona horaria de la institución. */
export interface Session {
  mode: SessionMode;
  start: string;
  end: string;
  late: string | null;
  state: 'SOON' | 'OPEN' | 'ENDED';
}
export interface SessionInput extends Omit<Session, 'state'> {
  date: string;
  title: string | null;
  item_id: string | null;
}
export interface LiveOption {
  item_id: string;
  title: string;
  date: string;
  start: string;
  end: string;
  late: string;
}
/** Lo que se proyecta en el salón. Sin código si todavía no es la hora o ya pasó. */
export interface RoomScreenData {
  title: string;
  session: Session;
  code: string | null;
  seconds: number;
  marked: number;
  total: number;
}
export interface OpenSession {
  id: string;
  course_id: string;
  course: string;
  title: string | null;
  needs_code: boolean;
  until: string;
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

export const sessions = {
  blank: (course: string, signal: AbortSignal) =>
    request<Data<SessionInput & { classes: LiveOption[] }>>(
      'GET',
      `/courses/${course}/attendance/sessions/new`,
      { signal },
    ).then(data),
  plan: (course: string, body: SessionInput, weeks: number) =>
    request<Data<CourseAttendance>>('POST', `/courses/${course}/attendance/sessions`, {
      body: { ...body, weeks },
    }).then(data),
  change: (sheet: string, body: SessionInput) =>
    request<Data<CourseAttendance>>('PUT', `/attendance/${sheet}/session`, { body }).then(data),
  screen: (sheet: string, signal: AbortSignal) =>
    request<Data<RoomScreenData>>('GET', `/attendance/${sheet}/code`, { signal }).then(data),
  open: (signal: AbortSignal) =>
    request<Data<OpenSession[]>>('GET', '/learn/attendance', { signal }).then(data),
  mark: (sheet: string, code: string) =>
    request<Data<{ status: string; already: boolean }>>('POST', `/learn/attendance/${sheet}`, {
      body: { code },
    }).then(data),
};
