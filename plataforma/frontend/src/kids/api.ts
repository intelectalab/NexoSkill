import { request } from '../http';
import type { Me } from '../institution/api';

/** Lo que muestra un equipo autorizado. */
export interface Faces {
  name: string;
  children: { name: string; drawing: string }[];
}

export interface Door {
  closes_at: string;
  devices: number;
}
export interface Classroom {
  id: string;
  name: string;
  open: Door | null;
}
export interface ClassroomDetail {
  open: Door | null;
  children: {
    id: string;
    name: string;
    drawing: string | null;
    problem: 'AUTHORIZATION' | 'SUSPENDED' | null;
  }[];
}
export interface Code {
  link: string;
  qr: string;
  minutes: number;
  open: Door | null;
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

export const kids = {
  /** Null: este equipo no está autorizado, o el ingreso se cerró. */
  faces: () => request<Data<Faces | null>>('GET', '/session/classroom').then(data),
  authorize: (code: string) =>
    request<Data<Faces>>('POST', '/session/classroom', { body: { code } }).then(data),
  touch: (drawing: string) =>
    request<Data<Me>>('POST', '/session/drawing', { body: { drawing } }).then(data),

  classrooms: (signal: AbortSignal) =>
    request<Data<Classroom[]>>('GET', '/classrooms', { signal }).then(data),
  classroom: (id: string, signal: AbortSignal) =>
    request<Data<ClassroomDetail>>('GET', `/classrooms/${id}`, { signal }).then(data),
  draw: (id: string, student_id: string, drawing: string) =>
    request<Data<ClassroomDetail>>('PUT', `/classrooms/${id}/drawings`, {
      body: { student_id, drawing },
    }).then(data),
  open: (id: string) => request<Data<Code>>('POST', `/classrooms/${id}/door`).then(data),
  close: (id: string) => request<undefined>('DELETE', `/classrooms/${id}/door`),
};
