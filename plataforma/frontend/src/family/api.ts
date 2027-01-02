import type { GameTask, PlayTime } from '../kids/games/api';
import type { Counts, Mark } from '../agenda/api';
import type { ItemType } from '../courses/api';
import type { MyCourse, MyGrades } from '../grades/api';
import { request } from '../http';
import type { AreaLevels, DayNote } from '../kinder/api';
import type { Relationship } from '../institution/api';

export interface Child {
  id: string;
  first_name: string;
  last_name: string;
  relationship: Relationship;
}
export interface Family {
  children: Child[];
  /** Cuántos le falta confirmar a la institución. */
  waiting: number;
}

export interface PendingWork {
  id: string;
  title: string;
  type: ItemType;
  course_id: string;
  course: string;
  at: string | null;
  /** LATE: pasó la fecha, pero todavía se abre. CLOSED: ya no se puede hacer. */
  state: 'OPEN' | 'LATE' | 'CLOSED';
}
export interface ChildCourse extends MyCourse {
  finished: number;
  required: number;
  percent: number;
}
export interface ChildDay extends Omit<DayNote, 'note'> {
  course: string;
  day: string;
  note: string | null;
}
export interface ChildAreas {
  course_id: string;
  course: string;
  levels: AreaLevels;
  comment: string | null;
}
export interface Overview extends Child {
  /** Null: no está en ningún curso de kinder. */
  kinder: { days: ChildDay[]; days_total?: number; areas: ChildAreas[] } | null;
  attendance: Counts;
  pending: PendingWork[];
  courses: ChildCourse[];
}
export interface ChildAttendance {
  total: Counts;
  courses: { id: string; title: string; counts: Counts }[];
  days: {
    id: string;
    course: string;
    date: string;
    title: string | null;
    status: Mark;
    reason: string | null;
    /** Lo que mandó la familia, mientras siga siendo una falta. */
    excuse: { status: 'PENDING' | 'ACCEPTED' | 'REJECTED'; reason: string } | null;
  }[];
  /** Si recibe los avisos de este hijo. Null: la institución no manda ninguno. */
  news?: boolean | null;
}
export interface ChildCourseDetail {
  grades: MyGrades;
  work: {
    id: string;
    title: string;
    type: ItemType;
    section: string;
    required: boolean;
    done: boolean;
  }[];
}

const get = <T>(path: string, signal: AbortSignal) =>
  request<{ data: T }>('GET', `/family${path}`, { signal }).then(({ data }) => data);

export interface HomePlay {
  age_group: number;
  today: GameTask[];
  time: PlayTime;
  choices: number[];
}

/** Una tarea de kinder: la hace el niño y la foto la envía su familia. */
export interface HomeWork {
  id: string;
  course_id: string;
  title: string;
  course: string;
  due_at: string | null;
  state: 'PENDING' | 'SENT' | 'REVIEWED';
  photos: number;
  /** Todavía recibe otra foto. */
  room: boolean;
}

export interface Home {
  home: boolean;
  devices: { id: string; since: string; last: string | null }[];
}

export const family = {
  games: (id: string, signal: AbortSignal) =>
    request<{ data: HomePlay }>('GET', `/family/${id}/games`, { signal }).then((r) => r.data),
  limit: (id: string, minutes: number) =>
    request<{ data: HomePlay }>('PUT', `/family/${id}/games/limit`, { body: { minutes } }).then(
      (r) => r.data,
    ),
  homeWork: (id: string, signal: AbortSignal) =>
    request<{ data: HomeWork[] }>('GET', `/family/${id}/home-work`, { signal }).then((r) => r.data),
  sendPhoto: (id: string, work: HomeWork, photo: File) => {
    const body = new FormData();
    body.set('file', photo);
    return request<{ data: HomeWork[] }>(
      'POST',
      `/family/${id}/home-work/${work.course_id}/${work.id}`,
      { body },
    ).then((r) => r.data);
  },
  /** Si se puede abrir su espacio desde aquí, y qué equipos lo recuerdan. */
  homes: (id: string, signal: AbortSignal) =>
    request<{ data: Home }>('GET', `/family/${id}/devices`, { signal }).then((r) => r.data),
  forgetHome: (id: string, device: string) =>
    request<{ data: Home }>('DELETE', `/family/${id}/devices/${device}`).then((r) => r.data),
  /** Desde aquí este equipo queda en el espacio del niño: para volver hay que ingresar. */
  enter: (id: string) => request('POST', '/session/child', { body: { student_id: id } }),
  mine: (signal: AbortSignal) => get<Family>('', signal),
  child: (id: string, signal: AbortSignal) => get<Overview>(`/${id}`, signal),
  attendance: (id: string, signal: AbortSignal) =>
    get<ChildAttendance>(`/${id}/attendance`, signal),
  excuse: (id: string, sheet: string, reason: string) =>
    request<{ data: ChildAttendance }>('POST', `/family/${id}/attendance/${sheet}/excuse`, {
      body: { reason },
    }).then(({ data }) => data),
  hear: (id: string, on: boolean) =>
    request<{ data: ChildAttendance }>('PUT', `/family/${id}/attendance/news`, {
      body: { on },
    }).then(({ data }) => data),
  course: (id: string, course: string, signal: AbortSignal) =>
    get<ChildCourseDetail>(`/${id}/courses/${course}`, signal),
};
