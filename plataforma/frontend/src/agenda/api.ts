import { request } from '../http';

export type EntryKind = 'OPENS' | 'CLOSES' | 'DUE' | 'CLASS' | 'EVENT';
export type EventAudience = 'PERSONAL' | 'COURSE' | 'STAFF' | 'ALL';

export interface Entry {
  id: string;
  kind: EntryKind;
  at: string;
  title: string;
  course: { id: string; title: string } | null;
  minutes: number | null;
  path: string | null;
  url: string | null;
  /** Ya lo terminó. */
  done: boolean;
  cancelled: boolean;
  /** Solo en lo que alguien escribió a mano. */
  event: { id: string; audience: EventAudience; editable: boolean } | null;
}
export interface EventInput {
  title: string;
  starts_at: string | null;
  minutes: number;
  url: string;
  audience: EventAudience;
  course_id: string | null;
}

export type Mark = 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED';
/** «percent»: de las clases que le tocaban. Null si todavía no hay ninguna. */
export type Counts = Record<Mark, number> & { percent: number | null };
export interface Excuse {
  sheet_id: string;
  student_id: string;
  student: string;
  date: string;
  reason: string;
}
export interface CourseAttendance {
  sheets: { id: string; date: string; title: string | null; counts: Counts }[];
  students: { id: string; name: string; counts: Counts }[];
  /** Clases en vivo que ya empezaron y no tienen lista. */
  classes: { item_id: string; title: string; at: string }[];
  /** Motivos que mandaron las familias y esperan respuesta. */
  excuses: Excuse[];
}
export interface Sheet {
  id: string | null;
  date: string;
  title: string | null;
  item_id: string | null;
  students: {
    id: string;
    name: string;
    status: Mark | null;
    reason: string;
    joined_at: string | null;
  }[];
}
export interface MyAttendance {
  counts: Counts;
  days: { id: string; date: string; title: string | null; status: Mark; reason: string | null }[];
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

export const agenda = {
  between: (from: Date, to: Date, signal: AbortSignal) =>
    request<Data<Entry[]>>(
      'GET',
      `/calendar?${new URLSearchParams({ from: from.toISOString(), to: to.toISOString() }).toString()}`,
      { signal },
    ).then(data),
  save: (id: string | null, body: EventInput) =>
    id === null
      ? request<unknown>('POST', '/calendar/events', { body })
      : request<unknown>('PUT', `/calendar/events/${id}`, { body }),
  remove: (id: string) => request<undefined>('DELETE', `/calendar/events/${id}`),
};

export const attendance = {
  course: (id: string, signal: AbortSignal) =>
    request<Data<CourseAttendance>>('GET', `/courses/${id}/attendance`, { signal }).then(data),
  blank: (course: string, item: string | null, signal: AbortSignal) =>
    request<Data<Sheet>>(
      'GET',
      `/courses/${course}/attendance/new${item === null ? '' : `?class=${item}`}`,
      { signal },
    ).then(data),
  sheet: (id: string, signal: AbortSignal) =>
    request<Data<Sheet>>('GET', `/attendance/${id}`, { signal }).then(data),
  save: (course: string, sheet: Sheet) =>
    request<Data<CourseAttendance>>('PUT', `/courses/${course}/attendance`, {
      body: {
        id: sheet.id,
        date: sheet.date,
        title: sheet.title,
        item_id: sheet.item_id,
        marks: sheet.students
          .filter((s) => s.status !== null)
          .map((s) => ({
            student_id: s.id,
            status: s.status,
            reason: s.status === 'EXCUSED' ? s.reason : null,
          })),
      },
    }).then(data),
  remove: (id: string) => request<Data<CourseAttendance>>('DELETE', `/attendance/${id}`).then(data),
  decide: (e: Excuse, accept: boolean) =>
    request<Data<CourseAttendance>>('POST', `/attendance/${e.sheet_id}/excuses/${e.student_id}`, {
      body: { accept },
    }).then(data),
  mine: (course: string, signal: AbortSignal) =>
    request<Data<MyAttendance>>('GET', `/learn/courses/${course}/attendance`, { signal }).then(
      data,
    ),
};
