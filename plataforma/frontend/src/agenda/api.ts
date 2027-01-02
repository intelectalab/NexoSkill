import { request } from '../http';
import type { Session } from './sessions';

export type EntryKind =
  'OPENS' | 'CLOSES' | 'DUE' | 'CLASS' | 'EVENT' | 'REMINDER' | 'PAYMENT' | 'STARTS' | 'ENDS';
/** Con qué casilla se muestra u oculta. */
export type EntryGroup = 'CLASS' | 'DUE' | 'EXAM' | 'PAYMENT' | 'COURSE' | 'EVENT';
export type EventAudience = 'PERSONAL' | 'COURSE' | 'STAFF' | 'ALL';

export interface Entry {
  id: string;
  kind: EntryKind;
  group: EntryGroup;
  /** Qué actividad es, si es de un curso. */
  type: string | null;
  at: string;
  /** No tiene hora. */
  all_day: boolean;
  title: string;
  course: { id: string; title: string } | null;
  minutes: number | null;
  path: string | null;
  url: string | null;
  /** Ya lo terminó. */
  done: boolean;
  cancelled: boolean;
  /** Todavía no se publica: lo ve solo quien enseña. */
  draft: boolean;
  /** Quien mira puede cambiarle la fecha. */
  movable: boolean;
  /** Al cambiarla se avisa a los alumnos. */
  tells: boolean;
  /** Las indicaciones de un evento. */
  note: string | null;
  /** Solo en lo que alguien escribió a mano. */
  event: { id: string; audience: EventAudience; editable: boolean; series: boolean } | null;
}
export type ItemKind = 'TASK' | 'QUIZ' | 'LIVE' | 'MOCK';
export interface Place {
  id: string;
  title: string;
  mode: 'GUIDED' | 'SELF' | 'MOCKS';
  sections: { id: string; title: string }[];
}
export interface ItemInput {
  type: ItemKind;
  title: string;
  course_id: string;
  section_id: string | null;
  opens_at: string | null;
  closes_at: string | null;
  minutes: number;
  url: string;
  text: string;
  times: number;
}
export interface EventInput {
  kind: 'EVENT' | 'REMINDER';
  note: string;
  /** Uno por semana, al crearlo. */
  times: number;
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
  sheets: {
    id: string;
    date: string;
    title: string | null;
    item_id: string | null;
    /** Null: una lista de siempre, sin hora. */
    session: Session | null;
    /** Ya hay alguien marcado: la hora se cambia, el día no. */
    day_fixed: boolean;
    counts: Counts;
  }[];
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
  session: Session | null;
  /** Todavía nadie tiene marca: lo que sale es una propuesta. */
  untouched?: boolean;
  day_fixed?: boolean;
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
  /** Con `child`, el de ese alumno, para su familia. */
  between: (from: Date, to: Date, signal: AbortSignal, child: string | null = null) =>
    request<Data<Entry[]>>(
      'GET',
      `${child === null ? '' : `/family/${child}`}/calendar?${new URLSearchParams({ from: from.toISOString(), to: to.toISOString() }).toString()}`,
      { signal },
    ).then(data),
  save: (id: string | null, body: EventInput) =>
    id === null
      ? request<unknown>('POST', '/calendar/events', { body })
      : request<unknown>('PUT', `/calendar/events/${id}`, { body }),
  remove: (id: string, following = false) =>
    request<undefined>('DELETE', `/calendar/events/${id}${following ? '?following=1' : ''}`),
  places: (signal: AbortSignal) =>
    request<Data<Place[]>>('GET', '/calendar/places', { signal }).then(data),
  create: (body: ItemInput) =>
    request<Data<{ id: string }>>('POST', '/calendar/items', { body }).then(data),
  move: (entry: Entry, at: string | null) =>
    request<unknown>('POST', '/calendar/move', {
      body: {
        entry: entry.id,
        at,
        course_id: entry.course?.id ?? null,
        mock: entry.type === 'MOCK',
      },
    }),
  link: (signal: AbortSignal) =>
    request<Data<{ url: string | null }>>('GET', '/calendar/link', { signal }).then(data),
  renewLink: () => request<Data<{ url: string | null }>>('POST', '/calendar/link').then(data),
  removeLink: () => request<undefined>('DELETE', '/calendar/link'),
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
