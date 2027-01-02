import type { Mark } from '../agenda/api';
import { request } from '../http';
import { wantedOf } from '../ui/wantedOf';

interface Counts {
  present: number;
  late: number;
  absent: number;
  excused: number;
  percent: number | null;
}
export interface CourseSheet {
  groups: { id: string; name: string }[];
  /** La asistencia cuenta para la nota. */
  graded: boolean;
  percent: number | null;
  sessions: { id: string; date: string; title: string | null; percent: number | null }[];
  people: (Counts & {
    id: string;
    name: string;
    marks: Record<string, Mark>;
    grade: string | null;
  })[];
}

export type View = 'low' | 'courses' | 'teachers';
interface Summary {
  courses: Record<string, string>;
  teachers: Record<string, string>;
  groups: { id: string; name: string }[];
  numbers: { percent: number | null; sessions: number; low: number };
}
export interface LowRow extends Counts {
  id: string;
  student_id: string;
  course_id: string;
  name: string;
  course: string;
}
export interface CourseRow extends Counts {
  id: string;
  title: string;
  teachers: string;
  sessions: number;
  low: number;
}
export interface TeacherRow {
  id: string;
  name: string;
  courses: number;
  sessions: number;
  low: number;
  percent: number | null;
}
export interface Shown {
  data: Summary & { rows: LowRow[] | CourseRow[] | TeacherRow[] };
  meta: { total: number; page: number; pages: number };
}

/** De dónde se descarga, desde «/api». */
export const sheets = {
  course: (id: string, group: string) =>
    `/api/v1/courses/${id}/report/attendance/export?${wantedOf({ group })}`,
  list: (wanted: string) => `/api/v1/reports/attendance/export?${wanted}`,
  months: (wanted: string) => `/api/v1/reports/attendance/months?${wanted}`,
};

export const attendanceReports = {
  course: (id: string, group: string, signal: AbortSignal) =>
    request<{ data: CourseSheet }>(
      'GET',
      `/courses/${id}/report/attendance${group === '' ? '' : `?${wantedOf({ group })}`}`,
      { signal },
    ).then((r) => r.data),
  list: (wanted: string, signal: AbortSignal) =>
    request<Shown>('GET', `/reports/attendance?${wanted}`, { signal }),
};
