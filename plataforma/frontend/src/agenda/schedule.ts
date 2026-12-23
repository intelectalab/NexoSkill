import { request } from '../http';

export interface Block {
  id: string;
  /** 1 es lunes. */
  weekday: number;
  /** «08:00», del reloj de la institución. */
  starts: string;
  ends: string;
  name: string;
  title: string | null;
  course_id: string | null;
  course: string | null;
  teacher: string;
  campus_id: string | null;
  campus: string | null;
  room: string | null;
}
export interface BlockInput {
  course_id: string | null;
  title: string | null;
  campus_id: string | null;
  room: string | null;
  weekday: number;
  starts: string;
  ends: string;
}
export interface Campus {
  id: string;
  name: string;
  address: string | null;
  capacity: number | null;
  open: boolean;
  /** En cuántos bloques de horario está. */
  blocks: number;
  manager: { id: string; name: string } | null;
}
export interface CampusInput {
  name: string;
  address: string;
  capacity: string;
  open: boolean;
  manager_id: string | null;
}
export interface Teacher {
  id: string;
  name: string;
  /** Cuánto suma su semana. */
  minutes: number;
}

type Data<T> = { data: T };
const data = <T>(r: Data<T>) => r.data;
const of = (teacher: string | null) => (teacher === null ? '' : `?teacher=${teacher}`);

export const timetable = {
  /** Sin docente, el de quien pregunta. */
  week: (teacher: string | null, signal: AbortSignal) =>
    request<Data<Block[]>>('GET', `/schedule${of(teacher)}`, { signal }).then(data),
  ofChild: (student: string, signal: AbortSignal) =>
    request<Data<Block[]>>('GET', `/family/${student}/schedule`, { signal }).then(data),
  teachers: (signal: AbortSignal) =>
    request<Data<Teacher[]>>('GET', '/schedule/teachers', { signal }).then(data),
  courses: (teacher: string | null, signal: AbortSignal) =>
    request<Data<{ id: string; title: string }[]>>('GET', `/schedule/courses${of(teacher)}`, {
      signal,
    }).then(data),
  save: (id: string | null, teacher: string | null, block: BlockInput) =>
    (id === null
      ? request<Data<Block[]>>('POST', '/schedule', { body: { ...block, teacher_id: teacher } })
      : request<Data<Block[]>>('PUT', `/schedule/${id}`, { body: { ...block } })
    ).then(data),
  remove: (id: string) => request<Data<Block[]>>('DELETE', `/schedule/${id}`).then(data),
};

export const campuses = {
  list: (signal: AbortSignal) => request<Data<Campus[]>>('GET', '/campuses', { signal }).then(data),
  save: (id: string | null, campus: CampusInput) =>
    request<Data<Campus[]>>(
      id === null ? 'POST' : 'PUT',
      `/campuses${id === null ? '' : `/${id}`}`,
      {
        body: { ...campus },
      },
    ).then(data),
  remove: (id: string) => request<Data<Campus[]>>('DELETE', `/campuses/${id}`).then(data),
};
