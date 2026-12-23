import type { Counts, Mark } from '../agenda/api';
import type { ItemType } from '../courses/api';
import type { MyCourse, MyGrades } from '../grades/api';
import { request } from '../http';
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
export interface Overview extends Child {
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
  }[];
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

export const family = {
  mine: (signal: AbortSignal) => get<Family>('', signal),
  child: (id: string, signal: AbortSignal) => get<Overview>(`/${id}`, signal),
  attendance: (id: string, signal: AbortSignal) =>
    get<ChildAttendance>(`/${id}/attendance`, signal),
  course: (id: string, course: string, signal: AbortSignal) =>
    get<ChildCourseDetail>(`/${id}/courses/${course}`, signal),
};
