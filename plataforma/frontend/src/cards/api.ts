import { request } from '../http';

/** Un alumno y su carné. */
export interface StudentCard {
  id: string;
  name: string;
  /** Null: se anuló y todavía no se le hizo otro. */
  card: { id: string; code: string; qr: string } | null;
  /** El anterior, mientras siga sirviendo. */
  before: { id: string; code: string; until: string } | null;
}
export type Whose = { group_id: string } | { course_id: string } | { student_ids: string[] };

/** «NO»: no se marcó, y el mensaje dice por qué. */
export interface Reading {
  result: 'PRESENT' | 'LATE' | 'ALREADY' | 'NO';
  name: string | null;
  message: string | null;
  courses: {
    title: string;
    status: 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED';
    already: boolean;
  }[];
}

interface Data<T> {
  data: T;
}
const data = <T>(answer: Data<T>) => answer.data;

export const cards = {
  /** Los trae, y hace el de quien nunca tuvo. Una lista larga llega por partes. */
  prepare: (whose: Whose, page = 1) =>
    request<Data<StudentCard[]> & { total: number }>('POST', '/student-cards', {
      body: { ...whose, page },
    }),
  /** El de alguien a quien se le anuló. */
  another: (student: string) =>
    request<Data<StudentCard[]>>('POST', '/student-cards', {
      body: { student_ids: [student], again: true },
    }).then(data),
  renew: (card: string, days: 0 | 7) =>
    request<Data<StudentCard>>('POST', `/student-cards/${card}/renew`, { body: { days } }).then(
      data,
    ),
  revoke: (card: string) =>
    request<Data<StudentCard>>('DELETE', `/student-cards/${card}`).then(data),
  read: (code: string) =>
    request<Data<Reading>>('POST', '/attendance/scan', { body: { code } }).then(data),
};
