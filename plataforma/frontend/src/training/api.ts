import { request } from '../http';

export type State = 'OK' | 'PENDING' | 'LATE';

/** Un curso que se le pide a la gente, con fecha límite. */
export interface Assignment {
  id: string;
  course_id: string;
  course: string;
  /** Null: a toda la institución. */
  area: string | null;
  required: boolean;
  due_on: string;
  late: boolean;
  /** Cuántos meses vale. Null: no vence. */
  renew_months: number | null;
  total: number;
  ok: number;
  reminded_today: boolean;
}
export interface Assignments {
  data: Assignment[];
  courses: { id: string; title: string }[];
  areas: { id: string; name: string }[];
}
export interface AssignmentInput {
  course_id: string;
  area_id: string | null;
  required: boolean;
  due_on: string;
  renew_months: number | null;
}

interface Count {
  id: string;
  course: string;
  ok: number;
  total: number;
}
export interface Area {
  id: string;
  name: string;
  people: number;
  responsible: { id: string; name: string } | null;
  courses: Count[];
}
export interface Areas {
  data: Area[];
  /** Quienes no están en ningún área. */
  rest: { people: number; courses: Count[] };
  percent: number | null;
  missing: number;
}
export interface Member {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  code: string | null;
}
export interface ReportRow {
  area: string | null;
  last_name: string;
  first_name: string;
  code: string | null;
  email: string | null;
  course: string;
  required: boolean;
  percent: number;
  state: State;
  done_on: string | null;
  due_on: string;
  valid_until: string | null;
}

export type RecordKind = 'TRAINING' | 'INDUCTION' | 'PRACTICE' | 'DRILL';
/** NO_EXAM: el curso no evalúa. UNKNOWN: lo llevó otra vez y la nota de esa vez no se guarda. */
export type RecordResult = 'PASSED' | 'FAILED' | 'REVIEW' | 'NOT_TAKEN' | 'NO_EXAM' | 'UNKNOWN';
interface RecordPerson {
  last_name: string;
  first_name: string;
  document: string | null;
  area: string | null;
  result: RecordResult;
  grade: string | null;
}
export interface RecordSession {
  course_id: string;
  title: string;
  hours: number | null;
  trainers: string[];
  first_on: string | null;
  last_on: string | null;
  attendees: (RecordPerson & {
    date: string;
    time: string;
    valid_until: string | null;
    renewal: 'SOON' | 'EXPIRED' | null;
  })[];
  missing: (RecordPerson & { percent: number; due_on: string | null })[];
}
/** Lo que no se sabe es null, nunca supuesto. */
export interface TrainingRecord {
  employer: Record<'name' | 'tax_id' | 'address' | 'activity', string | null>;
  sessions: RecordSession[];
  courses: { id: string; title: string }[];
  areas: { id: string; title: string }[];
}

/** Lo que le toca a quien está mirando. */
export interface MyCourse {
  course_id: string;
  title: string;
  required: boolean;
  percent: number;
  state: State;
  due_on: string;
  valid_until: string | null;
  renew_months: number | null;
  can_renew: boolean;
}
export interface Mine {
  area: string | null;
  courses: MyCourse[];
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;
const signaled = (signal?: AbortSignal) => (signal ? { signal } : {});

export const training = {
  assignments: (signal: AbortSignal) =>
    request<Assignments>('GET', '/training/assignments', { signal }),
  assign: (body: AssignmentInput) =>
    request<Assignments>('POST', '/training/assignments', { body }),
  unassign: (id: string) => request<Assignments>('DELETE', `/training/assignments/${id}`),
  remind: (id: string) => request<Assignments>('POST', `/training/assignments/${id}/remind`),
  areas: (signal: AbortSignal) => request<Areas>('GET', '/training/areas', { signal }),
  saveArea: (id: string | null, body: { name: string; responsible_id: string | null }) =>
    request<Areas>(id ? 'PUT' : 'POST', `/training/areas${id ? `/${id}` : ''}`, { body }),
  removeArea: (id: string) => request<Areas>('DELETE', `/training/areas/${id}`),
  members: (area: string, signal?: AbortSignal) =>
    request<Data<Member[]>>('GET', `/training/areas/${area}/members`, signaled(signal)).then(data),
  addMembers: (area: string, body: { person_id: string } | { list: string }) =>
    request<Data<Member[]> & { added: number; unknown: string[] }>(
      'POST',
      `/training/areas/${area}/members`,
      { body },
    ),
  removeMember: (area: string, person: string) =>
    request<Data<Member[]>>('DELETE', `/training/areas/${area}/members/${person}`).then(data),
  report: () => request<Data<ReportRow[]>>('GET', '/training/report').then(data),
  record: (query: string, signal: AbortSignal) =>
    request<Data<TrainingRecord>>('GET', `/training/record?${query}`, { signal }).then(data),
  mine: (signal: AbortSignal) =>
    request<Data<Mine>>('GET', '/training/mine', { signal }).then(data),
  renew: (course: string) =>
    request<Data<Mine>>('POST', `/training/mine/${course}/renew`).then(data),
};
