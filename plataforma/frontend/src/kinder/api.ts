import { request } from '../http';

export type Ate = 'ALL' | 'SOME' | 'NONE';
export type Mood = 'HAPPY' | 'CALM' | 'TIRED';
export interface DayNote {
  ate: Ate;
  rested: boolean;
  mood: Mood;
  note: string;
}
export interface DaySheet {
  day: string;
  today: string;
  sent_at: string | null;
  saved: boolean;
  /** Cuántos faltaron ese día: no llevan agenda. */
  absent: number;
  students: (DayNote & { id: string; name: string })[];
}

export type Area = 'PERSONAL' | 'MOTOR' | 'LANGUAGE' | 'MATH' | 'SCIENCE';
export type AreaLevel = 'START' | 'PROCESS' | 'ACHIEVED';
export type AreaLevels = Partial<Record<Area, AreaLevel>>;
export interface ChildAreas {
  id: string;
  name: string;
  levels: AreaLevels;
  comment: string;
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

/** El jardín hoy. */
export interface GardenDay {
  children: number;
  present: number;
  /** Sin asistencia registrada. */
  unmarked: number;
  /** A cuántos falta mandarles la agenda. */
  untold: number;
  games: { assigned: number; percent: number | null };
  /** El único curso que hay. Null: hay varios, o ninguno. */
  course_id: string | null;
  rooms: { id: string; name: string; children: number; present: number; teachers: string[] }[];
  /** Con algún área en inicio. */
  help: { id: string; name: string; areas: Area[] }[];
  more_help: number;
}

export const kinder = {
  today: (signal: AbortSignal) =>
    request<Data<GardenDay>>('GET', '/kinder/today', { signal }).then(data),
  day: (course: string, day: string | null, signal: AbortSignal) =>
    request<Data<DaySheet>>('GET', `/courses/${course}/day${day === null ? '' : `?day=${day}`}`, {
      signal,
    }).then(data),
  saveDay: (course: string, sheet: DaySheet, send: boolean) =>
    request<Data<DaySheet>>('PUT', `/courses/${course}/day`, {
      body: {
        day: sheet.day,
        send,
        notes: sheet.students.map(({ id, ate, rested, mood, note }) => ({
          student_id: id,
          ate,
          rested,
          mood,
          note,
        })),
      },
    }).then(data),
  areas: (course: string, signal: AbortSignal) =>
    request<Data<ChildAreas[]>>('GET', `/courses/${course}/areas`, { signal }).then(data),
  assess: (course: string, child: ChildAreas) =>
    request<Data<ChildAreas[]>>('PUT', `/courses/${course}/areas/${child.id}`, {
      body: { levels: child.levels, comment: child.comment },
    }).then(data),
};
