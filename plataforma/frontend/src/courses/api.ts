import type { FileInfo } from '../files';
import type { QuizSettings, TaskSettings } from '../grades/api';
import { request } from '../http';
import type { Level } from '../theme/palette';
import type { AnySettings, SharedType } from '../participation/api';
import type { ActivityState, Level as PracticeLevel } from '../questions/api';
import type { Scene } from '../questions/board/draft';
import type { Picked } from '../questions/QuestionPicker';

export type ItemType =
  | 'LABEL'
  | 'TEXT'
  | 'LINK'
  | 'DOCUMENT'
  | 'AUDIO'
  | 'FOLDER'
  | 'BOOK'
  | 'SLIDES'
  | 'ACTIVITY'
  | 'QUIZ'
  | 'TASK'
  | 'PRACTICE'
  | 'CERTIFICATE'
  | SharedType;

export interface Page {
  title: string;
  body: string;
}

/** Una lámina para mirar, con el texto que la acompaña. */
export interface Slide extends Scene {
  text: string | null;
}

export interface Rule {
  visible: boolean;
  required: boolean;
  completion: 'VIEW' | 'MANUAL' | 'SUBMIT' | 'POST' | 'WATCH';
  opens_at: string | null;
  closes_at: string | null;
  after: string | null;
}

/** Lo que pide una «Práctica por niveles». */
export interface PracticeSettings {
  topic_id: string;
  topic: string;
  level: PracticeLevel;
}

export interface DraftItem {
  id: string;
  section_id: string;
  type: ItemType;
  title: string;
  text: string | null;
  url: string | null;
  file: FileInfo | null;
  files: FileInfo[];
  pages: Page[];
  slides?: Slide[];
  practice?: PracticeSettings | null;
  questions: Picked[];
  /** Solo en cuestionarios y tareas. */
  graded?: QuizSettings | TaskSettings | null;
  /** Solo en lo que lleva «Participar», los videos y las clases. */
  shared?: (AnySettings & { waiting?: number }) | null;
  rule: Rule;
}

export interface Person {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  code: string | null;
}

export interface Draft {
  id: string;
  title: string;
  summary: string | null;
  sequential: boolean;
  /** Null: el de la institución. */
  level: Level | null;
  /** En kinder: el dibujo y el color de su mundo. Null: los de siempre para ese curso. */
  drawing?: string | null;
  world?: number | null;
  cover?: Scene | null;
  version: number | null;
  published_at: string | null;
  has_changes: boolean;
  sections: { id: string; title: string; hidden?: boolean; items: DraftItem[] }[];
  teachers?: Person[];
  can_choose_teachers?: boolean;
  /** Los tipos que más usa quien lo abre. */
  frequent?: ItemType[];
}

export interface CourseSummary {
  id: string;
  title: string;
  summary: string | null;
  /** Null: el de la institución. */
  level?: Level | null;
  cover?: Scene | null;
  students: number;
  published: boolean;
  has_changes: boolean;
}

export interface ItemInput {
  section_id: string;
  type: ItemType;
  title: string;
  text?: string;
  url?: string;
  file_id?: string;
  file_ids?: string[];
  pages?: Page[];
  slides?: Slide[];
  question_ids?: string[];
  graded?: QuizSettings | TaskSettings;
  shared?: AnySettings;
  topic_id?: string;
  level?: PracticeLevel;
  rule: Rule;
}

/** Lo que se comparte de una vez. Va con las reglas de siempre. */
export interface ShareInput extends Pick<
  ItemInput,
  'title' | 'text' | 'url' | 'file_id' | 'shared'
> {
  type: 'LABEL' | 'LINK' | 'VIDEO' | 'DOCUMENT' | 'AUDIO';
}

export interface Group {
  id: string;
  name: string;
  members: number;
  courses: { id: string; title: string }[];
}

/** Solo en los cursos de kinder. */
export interface StarCount {
  got: number;
  of: number;
}
export interface WorldLook {
  drawing?: string | null;
  world?: number | null;
  stars?: StarCount;
}

export type Lock =
  | { reason: 'OPENS' | 'CLOSED'; at: string }
  | { reason: 'AFTER'; item: string }
  /** Hay una cuota vencida. */
  | { reason: 'PAYMENT' }
  /** Solo lo está probando: se abre al comprarlo. */
  | { reason: 'TRIAL' };

export interface LearnItem {
  id: string;
  type: ItemType;
  title: string;
  required: boolean;
  completion: Rule['completion'];
  done: boolean;
  lock: Lock | null;
  stars?: StarCount | null;
  /** Se publicó hace poco y todavía no lo abre. */
  new?: boolean;
  text: string | null;
}

export interface LearnCourse extends WorldLook {
  /** Hay una cuota vencida: algo espera hasta que la pague. */
  on_hold?: boolean;
  /** Lo está probando: solo se abre el comienzo. */
  on_trial?: boolean;
  id: string;
  title: string;
  summary: string | null;
  level: Level | null;
  cover?: Scene | null;
  /** Sus nombres. */
  teachers?: string[];
  progress: number;
  sections: { id: string; title: string; items: LearnItem[] }[];
}

export interface OpenItem {
  id: string;
  level: Level | null;
  type: ItemType;
  title: string;
  completion: Rule['completion'];
  done: boolean;
  content: {
    text?: string;
    url?: string;
    file?: FileInfo;
    files?: FileInfo[];
    pages?: Page[];
    slides?: Slide[];
    practice?: PracticeSettings;
    activity?: ActivityState;
  };
}

export interface AddResult {
  added: number;
  unknown: string[];
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;
const draft = (r: Data<Draft>) => r.data;

export const courses = {
  list: (q: string, signal: AbortSignal) =>
    request<Data<CourseSummary[]>>('GET', `/courses?${new URLSearchParams({ q }).toString()}`, {
      signal,
    }).then(data),
  create: (title: string) =>
    request<Data<Draft>>('POST', '/courses', { body: { title } }).then(draft),
  get: (id: string, signal?: AbortSignal) =>
    request<Data<Draft>>('GET', `/courses/${id}`, signal ? { signal } : {}).then(draft),
  settings: (
    id: string,
    body: {
      title: string;
      summary: string;
      sequential: boolean;
      level: Level | null;
      drawing: string | null;
      world: number | null;
    },
  ) => request<Data<Draft>>('PUT', `/courses/${id}`, { body }).then(draft),
  /** Null la quita. */
  cover: (id: string, cover: Scene | null) =>
    request<Data<Draft>>('PUT', `/courses/${id}/cover`, { body: { cover } }).then(draft),
  publish: (id: string) =>
    request<Data<{ version: number }>>('POST', `/courses/${id}/publish`).then(data),
  teachers: (id: string, teacher_ids: string[]) =>
    request<undefined>('PUT', `/courses/${id}/teachers`, { body: { teacher_ids } }),
  addSection: (id: string, title: string) =>
    request<Data<Draft>>('POST', `/courses/${id}/sections`, { body: { title } }).then(draft),
  renameSection: (id: string, title: string) =>
    request<Data<Draft>>('PUT', `/sections/${id}`, { body: { title } }).then(draft),
  deleteSection: (id: string) => request<Data<Draft>>('DELETE', `/sections/${id}`).then(draft),
  moveSection: (id: string, direction: 'up' | 'down') =>
    request<Data<Draft>>('POST', `/sections/${id}/move`, { body: { direction } }).then(draft),
  hideSection: (id: string, hidden: boolean) =>
    request<Data<Draft>>('PUT', `/sections/${id}/visibility`, { body: { hidden } }).then(draft),
  /** Todo junto o nada. `shown`: si los alumnos ya lo ven. */
  share: (course: string, section_id: string, items: ShareInput[], publish: boolean) =>
    request<Data<Draft> & { shown: boolean }>('POST', `/courses/${course}/share`, {
      body: { section_id, items, publish },
    }).then(({ data: next, shown }) => ({ draft: next, shown })),
  practiceTopics: (course: string, signal: AbortSignal) =>
    request<Data<{ id: string; unit: string; title: string; levels: PracticeLevel[] }[]>>(
      'GET',
      `/courses/${course}/practice-topics`,
      { signal },
    ).then(data),
  addItem: (course: string, input: ItemInput) =>
    request<Data<Draft>>('POST', `/courses/${course}/items`, { body: input }).then(draft),
  updateItem: (id: string, input: ItemInput) =>
    request<Data<Draft>>('PUT', `/items/${id}`, { body: input }).then(draft),
  deleteItem: (id: string) => request<Data<Draft>>('DELETE', `/items/${id}`).then(draft),
  moveItem: (id: string, direction: 'up' | 'down') =>
    request<Data<Draft>>('POST', `/items/${id}/move`, { body: { direction } }).then(draft),
  /** Lo lleva a otro lugar, también de otra sección. */
  placeItem: (id: string, section_id: string, position: number) =>
    request<Data<Draft>>('POST', `/items/${id}/move`, { body: { section_id, position } }).then(
      draft,
    ),
  fileLink: (course: string, file: string) =>
    request<Data<{ url: string }>>('GET', `/courses/${course}/files/${file}`).then(
      ({ data: { url } }) => url,
    ),
  participants: (id: string, signal?: AbortSignal) =>
    request<
      Data<{ students: (Person & { progress: number })[]; groups: { id: string; name: string }[] }>
    >('GET', `/courses/${id}/participants`, signal ? { signal } : {}).then(data),
  enroll: (id: string, body: { student_ids: string[] } | { list: string }) =>
    request<Data<AddResult>>('POST', `/courses/${id}/participants`, { body }).then(data),
  unenroll: (id: string, student: string) =>
    request<undefined>('DELETE', `/courses/${id}/participants/${student}`),
  linkGroup: (id: string, group_id: string) =>
    request<Data<{ added: number }>>('POST', `/courses/${id}/groups`, { body: { group_id } }).then(
      data,
    ),
  unlinkGroup: (id: string, group: string) =>
    request<undefined>('DELETE', `/courses/${id}/groups/${group}`),
  people: (role: 'STUDENT' | 'TEACHER', q: string, signal: AbortSignal) =>
    request<Data<Person[]>>(
      'GET',
      `/course-people?${new URLSearchParams({ role, q }).toString()}`,
      {
        signal,
      },
    ).then(data),
};

export const groups = {
  list: (signal?: AbortSignal) =>
    request<Data<Group[]>>('GET', '/groups', signal ? { signal } : {}).then(data),
  create: (name: string) => request<Data<{ id: string }>>('POST', '/groups', { body: { name } }),
  rename: (id: string, name: string) =>
    request<undefined>('PUT', `/groups/${id}`, { body: { name } }),
  remove: (id: string) => request<undefined>('DELETE', `/groups/${id}`),
  members: (id: string) => request<Data<Person[]>>('GET', `/groups/${id}/members`).then(data),
  add: (id: string, body: { student_ids: string[] } | { list: string }) =>
    request<Data<AddResult>>('POST', `/groups/${id}/members`, { body }).then(data),
  removeMember: (id: string, student: string) =>
    request<undefined>('DELETE', `/groups/${id}/members/${student}`),
};

export const learn = {
  /** Avisos cortos para los niños de kinder, que se les leen en voz alta. */
  spoken: (signal: AbortSignal) =>
    request<{ data: { id: string; text: string }[] }>('GET', '/learn/courses/spoken', {
      signal,
    }).then((r) => r.data),
  list: (signal: AbortSignal) =>
    request<
      Data<
        (WorldLook & {
          id: string;
          title: string;
          summary: string | null;
          cover?: Scene | null;
          progress: number;
          /** Hay una cuota vencida. */
          on_hold?: boolean;
          on_trial?: boolean;
          /** Lo primero que le falta y ya se abre. */
          next: { id: string; title: string; type: ItemType } | null;
        })[]
      >
    >('GET', '/learn/courses', { signal }).then(data),
  course: (id: string, signal?: AbortSignal) =>
    request<Data<LearnCourse>>('GET', `/learn/courses/${id}`, signal ? { signal } : {}).then(data),
  item: (course: string, item: string, signal?: AbortSignal) =>
    request<Data<OpenItem>>(
      'GET',
      `/learn/courses/${course}/items/${item}`,
      signal ? { signal } : {},
    ).then(data),
  /** Un niño avisa que hizo su tarea: su docente la recibe para mirarla. */
  doneAtHome: (course: string, item: string) =>
    request<undefined>('POST', `/learn/courses/${course}/tasks/${item}/home`),
  done: (course: string, item: string) =>
    request<Data<LearnCourse>>('POST', `/learn/courses/${course}/items/${item}/done`).then(data),
};
