import type { Area } from './areas';
import type { Block } from '../agenda/schedule';
import type { FileInfo } from '../files';
import type { QuizSettings, TaskSettings } from '../grades/api';
import { request } from '../http';
import type { Level } from '../theme/palette';
import type { AnySettings, SharedType } from '../participation/api';
import type { ActivityState, Level as PracticeLevel } from '../questions/api';
import type { Scene } from '../questions/board/draft';
import type { Layout, Style } from '../questions/presentation';
import type { Picked } from '../questions/QuestionPicker';
import type { ScormSettings } from '../scorm/api';
import type { ExternalSettings } from '../tools/api';
import { listed } from '../ui/listed';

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
  | 'SCORM'
  | 'EXTERNAL'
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

/** Algo que se tiene que cumplir para que otra cosa se abra. */
export interface Condition {
  kind: 'DONE' | 'GRADE' | 'FROM' | 'GROUP';
  item?: string;
  min?: number | null;
  max?: number | null;
  at?: string;
  group?: string;
}
export interface Conditions {
  join: 'ALL' | 'ANY';
  list: Condition[];
}
/** Lo mismo, dicho al alumno: con el nombre de cada cosa. */
export interface Missing {
  kind: Condition['kind'];
  item: string | null;
  min: number | null;
  max: number | null;
  at: string | null;
  group: string | null;
}

export interface Rule {
  visible: boolean;
  required: boolean;
  completion: 'VIEW' | 'MANUAL' | 'READ' | 'SUBMIT' | 'POST' | 'WATCH' | 'PASS';
  /** Con PASS: el porcentaje que se pide. Null: la nota de aprobar del curso. */
  min_percent?: number | null;
  comments?: boolean;
  opens_at: string | null;
  closes_at: string | null;
  after: string | null;
  conditions?: Conditions | null;
  /** Solo lo ven estas secciones. Sin nada, todos los del curso. */
  groups?: string[] | null;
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
  /** Cómo se abre un enlace. */
  show?: LinkShow;
  /** Cuál de los certificados del curso muestra. Null: el primero. */
  certificate_id?: string | null;
  /** Cómo se presenta el sitio de un enlace. */
  preview?: LinkPreview | null;
  /** Un archivo, si se ofrece descargarlo. */
  download?: boolean;
  url: string | null;
  file: FileInfo | null;
  files: FileInfo[];
  pages: Page[];
  slides?: Slide[];
  practice?: PracticeSettings | null;
  questions: Picked[];
  /** Cómo se ven las de una actividad. */
  layout?: Layout;
  style?: Style;
  /** Solo en cuestionarios y tareas. */
  graded?: QuizSettings | TaskSettings | null;
  /** Solo en lo que lleva «Participar», los videos y las clases. */
  shared?: (AnySettings & { waiting?: number }) | null;
  /** Solo en los paquetes. */
  scorm?: ScormSettings | null;
  /** Solo en las herramientas externas. */
  external?: ExternalSettings | null;
  rule: Rule;
}

export interface Person {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  code: string | null;
  /** Se le buscó para enseñar y todavía solo estudia. */
  needs_role?: boolean;
}

/** Con docente, a su ritmo o solo simulacros: sin clases. */
export type CourseMode = 'GUIDED' | 'SELF' | 'MOCKS';

export type Difficulty = 'BASIC' | 'MIDDLE' | 'ADVANCED';

/** Lo que se decide de un curso. Va por partes: lo que no viaja, no cambia. */
export type SetupInput = Partial<
  Pick<
    Draft,
    | 'title'
    | 'short_name'
    | 'summary'
    | 'sequential'
    | 'level'
    | 'drawing'
    | 'world'
    | 'category'
    | 'difficulty'
    | 'goals'
    | 'mode'
    | 'has_practice'
    | 'has_mocks'
    | 'has_ranking'
    | 'is_template'
    | 'hours'
    | 'starts_on'
    | 'ends_on'
    | 'enroll_from'
    | 'enroll_until'
    | 'access_days'
    | 'after_end'
    | 'after_days'
    | 'seats'
    | 'enroll_key'
    | 'self_enroll'
    | 'is_public'
    | 'is_featured'
  > & {
    modules: number;
    /** Cuándo se abre cada módulo; el que falta, desde el inicio. */
    openings: Record<string, string | null>;
    /** Cómo se abre cada módulo y con cuánto se aprueba. El que falta, para todos. */
    gates: Record<string, { with: OpensWith | null; percent: number }>;
  }
>;

/** `sections`: lo que en pantalla se llama «módulo». Unidad, sección y módulo son lo mismo. */
export interface Draft {
  id: string;
  /** Las secciones que puede tener cada elemento. */
  groups?: { id: string; name: string }[];
  /** Esta instalación tiene dónde abrir paquetes SCORM. */
  offers_scorm?: boolean;
  /** La institución registró alguna herramienta externa. */
  offers_external?: boolean;
  title: string;
  short_name?: string | null;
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
  category?: string | null;
  difficulty?: Difficulty | null;
  goals?: string | null;
  mode?: CourseMode;
  /** Sus pestañas «Practicar» y «Simulacros». Rigen apenas se guardan. */
  has_practice?: boolean;
  has_mocks?: boolean;
  has_ranking?: boolean;
  /** Sirve de punto de partida para otros. Se dicta como cualquiera. */
  is_template?: boolean;
  hours?: number | null;
  /** Días sin hora, como «2027-01-12». Rigen apenas se guardan; no esperan a publicar. */
  starts_on?: string | null;
  ends_on?: string | null;
  enroll_from?: string | null;
  enroll_until?: string | null;
  /** Sin fecha de fin: los días que tiene cada persona desde que entra. */
  access_days?: number | null;
  after_end?: 'DAYS' | 'ALWAYS' | 'CLOSED';
  after_days?: number;
  seats?: number | null;
  enroll_key?: string | null;
  /** Gratuito: cualquiera de la institución se inscribe por su cuenta. */
  self_enroll?: boolean;
  /** Se muestra en la página pública, y va primero ahí. */
  is_public?: boolean;
  is_featured?: boolean;
  /** Las formas de entrar que permite la institución. */
  ways?: ('SELF' | 'KEY')[];
  /** Se vende por módulos y estas cuotas todavía no abren ninguno. */
  empty_parts?: number[];
  /** Qué pago abre cada módulo. Null: no se cobra por módulos. Sin montos. */
  keys?: PayKeys | null;
  /** Se publica solo en ese momento. */
  publish_at?: string | null;
  /** Lo que los alumnos todavía no ven, y por qué. */
  publish_problem?: string | null;
  archived?: boolean;
  sections: {
    id: string;
    title: string;
    hidden?: boolean;
    opens_at?: string | null;
    opens_with?: OpensWith | null;
    pass_percent?: number;
    conditions?: Conditions | null;
    items: DraftItem[];
  }[];
  teachers?: Person[];
  can_choose_teachers?: boolean;
  /** El papel de quien lo abre. Null: es de la administración. */
  my_role?: CourseRole | null;
  /** Los tipos que más usa quien lo abre. */
  frequent?: ItemType[];
}

export interface CourseSummary {
  id: string;
  title: string;
  short_name?: string | null;
  is_template?: boolean;
  summary: string | null;
  /** Null: el de la institución. */
  level?: Level | null;
  cover?: Scene | null;
  drawing?: string | null;
  world?: number | null;
  category?: string | null;
  sections?: number;
  items?: number;
  teachers?: string[];
  starts_on?: string | null;
  publish_at?: string | null;
  /** Cuánto lleva el grupo, en promedio. Null: todavía no hay qué medir. */
  progress?: number | null;
  state?: 'ACTIVE' | 'DRAFT' | 'OVER';
  archived?: boolean;
  students: number;
  /** Se muestra en la página pública, y va primero ahí. */
  is_public?: boolean;
  is_featured?: boolean;
  published: boolean;
  has_changes: boolean;
}

export interface ItemInput {
  section_id: string;
  type: ItemType;
  title: string;
  text?: string;
  show?: LinkShow;
  certificate_id?: string | null;
  preview?: LinkPreview | null;
  download?: boolean;
  url?: string;
  file_id?: string;
  file_ids?: string[];
  pages?: Page[];
  slides?: Slide[];
  question_ids?: string[];
  layout?: Layout;
  style?: Style;
  graded?: QuizSettings | TaskSettings;
  shared?: AnySettings;
  /** Una clase que se repite: se crean todas de una vez. */
  repeat?: { every: 'WEEK' | 'TWICE'; second: string | null; times: number | '' };
  topic_id?: string;
  level?: PracticeLevel;
  scorm?: Omit<ScormSettings, 'package'>;
  external?: Omit<ExternalSettings, 'tool'>;
  rule: Rule;
}

/** Lo que se comparte de una vez. Va con las reglas de siempre. */
export interface ShareInput extends Pick<
  ItemInput,
  'title' | 'text' | 'url' | 'file_id' | 'shared' | 'preview'
> {
  type: 'LABEL' | 'LINK' | 'VIDEO' | 'DOCUMENT' | 'AUDIO';
}

/** Dentro del curso, en una ventana sobre él, en otra pestaña o, solo en los de antes, saliendo del curso. */
export type LinkShow = 'PAGE' | 'WINDOW' | 'TAB' | 'SAME';
export interface LinkPreview {
  title: string;
  /** Una copia guardada en la institución. */
  image: string | null;
  /** Si el sitio se deja ver dentro de otra página. */
  frames?: boolean | null;
}

export interface Category {
  id: string;
  name: string;
  /** «Ciencias › Química». */
  path?: string;
  /** La que la contiene. Hay un solo nivel. */
  parent?: string | null;
  drawing: string | null;
  /** Solo los suyos, sin los de las que tiene dentro. */
  courses: number;
}

/** Una categoría que se llama casi igual que la que se quiere crear. */
export type AlikeName = Pick<Category, 'id' | 'name' | 'courses'> & { path: string };

export interface Group {
  id: string;
  name: string;
  members: number;
  courses: { id: string; title: string; in_parts?: InParts }[];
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
  /** El curso entero: todavía no empieza, o ya terminó. `at` es un día, sin hora. */
  | { reason: 'STARTS' | 'ENDED'; at: string }
  | { reason: 'AFTER'; item: string }
  /** Hay una cuota vencida. */
  | { reason: 'PAYMENT' }
  /** Solo lo está probando: se abre al comprarlo. */
  | { reason: 'TRIAL' }
  /** Se vende por módulos y falta su pago. `at` es el día en que vence; null, falta completar los pagos. */
  | {
      reason: 'MODULE';
      at: string | null;
      company: boolean;
      /** Qué cuota lo abre: 0 es el pago inicial. */
      part?: number | null;
      /** Ya la pagó: el curso lleva su ritmo y espera su momento. */
      paid?: boolean;
      /** Cuánto es, y la orden que se paga ahora. Null: no la paga quien estudia, o no se le muestran montos. */
      amount?: string | null;
      order?: string | null;
      /** Se puede pagar en línea. */
      online?: boolean;
      /** Ya avisó que pagó. */
      review?: boolean;
      /** Qué más hace falta, además de pagarla. any: lo que ocurra primero. */
      needs?: { item: string | null; on: string | null; any: boolean } | null;
      /** Lo que además pide el docente para abrirlo. */
      also?: { any: boolean; missing: Missing[] } | null;
    }
  /** Le falta algo de lo que se pide para abrirlo: todo, o cualquiera. */
  | { reason: 'CONDITIONS'; any: boolean; missing: Missing[] }
  /** Primero se aprueba el módulo anterior. */
  | { reason: 'PREVIOUS'; item: string; percent?: number | null };

/** Al aprobar el módulo anterior; o con la compra, y gratis si aprueba el anterior. */
export type OpensWith = 'PREVIOUS' | 'EARNED';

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
  /** Está en espera por lo que se paga cada mes. */
  hold_month?: boolean;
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
  /** Este curso entrega certificado. Que la institución los tenga no basta. */
  gives_certificate?: boolean;
  mode?: CourseMode;
  /** Tiene temas para practicar, y simulacros. */
  practice?: boolean;
  mocks?: boolean;
  /** Tiene clases en vivo, horario de la semana, y con quién estudiar. */
  classes?: boolean;
  timetable?: boolean;
  people?: boolean;
  category?: string | null;
  starts_on?: string | null;
  ends_on?: string | null;
  /** El último día en que se ve. */
  last_day?: string | null;
  shut?: Lock | null;
  /** Se vende por módulos: cada sección dice cómo está. */
  by_modules?: boolean;
  sections: {
    id: string;
    title: string;
    items: LearnItem[];
    module?:
      | { reason: 'DONE' }
      | { reason: 'OPEN' }
      | Extract<Lock, { reason: 'MODULE' | 'PREVIOUS' }>
      | null;
    /** Lo está probando: se abre gratis si aprueba este otro. */
    earn?: { item: string; percent: number | null } | null;
  }[];
}

/** Una clase en vivo del curso. El enlace de la sala se pide al entrar. */
export interface CourseClass {
  id: string;
  title: string;
  starts_at: string;
  minutes: number;
  cancelled: boolean;
  recording: boolean;
  locked: boolean;
}

/** Un curso del alumno, en su lista. */
export interface MyCourse extends WorldLook {
  id: string;
  title: string;
  summary: string | null;
  cover?: Scene | null;
  category?: string | null;
  teachers?: string[];
  mode?: CourseMode;
  progress: number;
  /** De lo obligatorio. */
  activities?: { done: number; of: number };
  starts_on?: string | null;
  ends_on?: string | null;
  last_day?: string | null;
  shut?: Lock | null;
  /** Hay una cuota vencida. */
  on_hold?: boolean;
  /** Está en espera por lo que se paga cada mes. */
  hold_month?: boolean;
  on_trial?: boolean;
  /** Lo primero que le falta y ya se abre. */
  next: { id: string; title: string; type: ItemType } | null;
}

export interface OpenItem {
  id: string;
  level: Level | null;
  type: ItemType;
  title: string;
  completion: Rule['completion'];
  done: boolean;
  comments?: boolean;
  content: {
    text?: string;
    preview?: LinkPreview | null;
    show?: LinkShow;
    /** Lo que se publicó antes de que hubiera `show`. */
    new_tab?: boolean;
    certificate_id?: string | null;
    download?: boolean;
    url?: string;
    file?: FileInfo;
    files?: FileInfo[];
    pages?: Page[];
    slides?: Slide[];
    practice?: PracticeSettings;
    activity?: ActivityState;
  };
}

/** El papel de alguien del personal en un curso. */
export type CourseRole = 'TEACHER' | 'ASSISTANT' | 'TUTOR';
export interface Participant extends Person {
  status: 'ACTIVE' | 'PENDING' | 'ENDED' | 'CANCELLED' | 'TRIAL' | 'PAUSED';
  /** Cómo entró. Null: de antes de que se anotara. */
  method:
    | 'person'
    | 'list'
    | 'group'
    | 'key'
    | 'self'
    | 'wait'
    | 'sale'
    | 'plan'
    | 'company'
    | 'training'
    | 'guest'
    | 'moodle'
    | 'trial'
    | null;
  since: string;
  starts_on: string | null;
  /** El último día que entra. */
  ends_on: string | null;
  progress: number;
  up_to_date?: boolean | null;
  /** Está sin haber comprado. Solo lo recibe quien lleva las ventas. */
  no_order?: boolean;
}
/** part: 0 es el pago inicial; null, ninguno. free: sin costo. paid: cuántas personas ya lo pagaron. */
export interface PayKeys {
  parts: number;
  modules: Record<string, { part: number | null; free: boolean; paid: number }>;
}
/** El curso se paga por partes: quien entra a mano lo tiene todo abierto. */
export type InParts = 'MODULES' | 'PARTS' | null;
/** Cómo paga quien se matricula a mano en un curso por módulos. Vacío: no se elige, y se cobra por módulos. */
export interface Paying {
  /** UNTIL: ya pagó los primeros `paid` pagos, contando el inicial. */
  charge?: 'MODULES' | 'UNTIL' | 'PAID' | 'FREE';
  method?: string;
  paid?: number;
  receipt?: string;
}

export interface AddResult {
  added: number;
  unknown: string[];
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;
const draft = (r: Data<Draft>) => r.data;

export const categories = {
  list: (signal: AbortSignal) =>
    request<Data<Category[]>>('GET', '/course-categories', { signal }).then(data),
  /** `sure`: crearla aunque se parezca a otra. `name`: cómo quedó escrita. */
  save: (
    id: string | null,
    body: { name: string; drawing: string | null; parent?: string | null; sure?: boolean },
  ) =>
    request<Data<Category[]> & { name?: string }>(
      id ? 'PUT' : 'POST',
      `/course-categories${id ? `/${id}` : ''}`,
      { body },
    ),
  /** Cuánto de cada cosa apunta a ella. */
  uses: (id: string, signal: AbortSignal) =>
    request<Data<Record<string, number>>>('GET', `/course-categories/${id}/uses`, { signal }).then(
      data,
    ),
  merge: (id: string, into: string) =>
    request<Data<Category[]>>('POST', `/course-categories/${id}/merge`, { body: { into } }).then(
      data,
    ),
  order: (ids: string[]) =>
    request<Data<Category[]>>('PUT', '/course-categories/order', { body: { ids } }).then(data),
  remove: (id: string) =>
    request<Data<Category[]>>('DELETE', `/course-categories/${id}`).then(data),
};

export const courses = {
  /** Para elegir uno. Los archivados solo están en su lista. */
  list: async (q: string, signal: AbortSignal) =>
    (await courses.every(q, signal)).data.filter((c) => !c.archived),
  /** Todos, aunque hagan falta varias vueltas: quien elige uno tiene que poder encontrarlo. */
  every: async (q: string, signal: AbortSignal) => {
    const first = await courses.cards(q, signal);
    const all = [...first.data];
    for (let page = 2; all.length < (first.total ?? 0); page++) {
      const { data: next } = await courses.cards(q, signal, { page });
      if (next.length === 0) break;
      all.push(...next);
    }
    return { ...first, data: all };
  },
  /** `total`: cuántos hay, aunque no quepan todos en la respuesta. */
  cards: (
    q: string,
    signal: AbortSignal,
    {
      templates = false,
      limit,
      except,
      templatesFirst = false,
      state = '',
      category = '',
      page = 1,
    }: {
      templates?: boolean;
      limit?: number;
      except?: string;
      templatesFirst?: boolean;
      /** OPEN: los que no terminaron. */
      state?: string;
      category?: string;
      page?: number;
    } = {},
  ) =>
    request<
      Data<CourseSummary[]> & {
        categories?: string[];
        areas?: Area[];
        total?: number;
        /** Tiene alguno, aunque este filtro no muestre ninguno. */
        any?: boolean;
      }
    >(
      'GET',
      `/courses?${new URLSearchParams({
        q,
        ...(templates ? { templates: '1' } : {}),
        ...(templatesFirst ? { templates_first: '1' } : {}),
        ...(state ? { state } : {}),
        ...(category ? { category } : {}),
        ...(page > 1 ? { page: String(page) } : {}),
        ...(limit ? { limit: String(limit) } : {}),
        ...(except ? { except } : {}),
      }).toString()}`,
      { signal },
    ),
  /** `free`: uno parecido que nadie usa, si ese ya está tomado. */
  code: (code: string, except: string | undefined, signal: AbortSignal) =>
    request<Data<{ taken: boolean; free: string | null }>>(
      'GET',
      `/course-code?${new URLSearchParams({ code, ...(except ? { except } : {}) }).toString()}`,
      { signal },
    ).then(data),
  /** Empezar desde otro: todo menos sus alumnos, sus entregas y sus notas. */
  copy: (
    id: string,
    title: string,
    starts_on: string | null,
    more: { short_name?: string | null; visible?: boolean; is_public?: boolean } = {},
  ) =>
    request<Data<Draft>>('POST', `/courses/${id}/copy`, {
      body: { title, starts_on, ...more },
    }).then(draft),
  archive: (id: string, archived: boolean) =>
    request<undefined>('PUT', `/courses/${id}/archived`, { body: { archived } }),
  /** Null: ya no se muestra solo. */
  schedule: (id: string, at: string | null) =>
    request<Data<Draft>>('PUT', `/courses/${id}/schedule`, { body: { at } }).then(draft),
  /** Sin decir otra cosa, nace oculto. */
  create: (body: {
    title: string;
    short_name?: string | null;
    category?: string | null;
    visible?: boolean;
    is_public?: boolean;
  }) => request<Data<Draft>>('POST', '/courses', { body }).then(draft),
  visible: (id: string, visible: boolean) =>
    request<Data<Draft>>('PUT', `/courses/${id}/visible`, { body: { visible } }).then(draft),
  get: (id: string, signal?: AbortSignal) =>
    request<Data<Draft>>('GET', `/courses/${id}`, signal ? { signal } : {}).then(draft),
  settings: (id: string, body: SetupInput) =>
    request<Data<Draft>>('PUT', `/courses/${id}`, { body }).then(draft),
  /** Null la quita. */
  cover: (id: string, cover: Scene | null) =>
    request<Data<Draft>>('PUT', `/courses/${id}/cover`, { body: { cover } }).then(draft),
  /** Muestra ya lo que esperaba: cambios de quien no puede mostrarlos, o algo que se corrigió fuera. */
  publish: (id: string) =>
    request<Data<{ version: number | null; problem: string | null }>>(
      'POST',
      `/courses/${id}/publish`,
    ).then(data),
  teachers: (id: string, teacher_ids: string[]) =>
    request<undefined>('PUT', `/courses/${id}/teachers`, { body: { teacher_ids } }),
  addSection: (id: string, title: string) =>
    request<Data<Draft>>('POST', `/courses/${id}/sections`, { body: { title } }).then(draft),
  renameSection: (id: string, title: string) =>
    request<Data<Draft>>('PUT', `/sections/${id}`, { body: { title } }).then(draft),
  deleteSection: (id: string) => request<Data<Draft>>('DELETE', `/sections/${id}`).then(draft),
  moveSection: (id: string, direction: 'up' | 'down') =>
    request<Data<Draft>>('POST', `/sections/${id}/move`, { body: { direction } }).then(draft),
  /** La suelta en otro lugar. */
  placeSection: (id: string, position: number) =>
    request<Data<Draft>>('POST', `/sections/${id}/move`, { body: { position } }).then(draft),
  /** Las copias quedan debajo del original. */
  copySection: (id: string) => request<Data<Draft>>('POST', `/sections/${id}/copy`).then(draft),
  copyItem: (id: string) => request<Data<Draft>>('POST', `/items/${id}/copy`).then(draft),
  /** Elementos de otro curso, con sus preguntas. */
  bring: (id: string, from: string, section_id: string, items: string[]) =>
    request<Data<Draft>>('POST', `/courses/${id}/bring`, {
      body: { from, section_id, items },
    }).then(draft),
  /** Lo mismo, con cada cosa a su módulo. Sin módulo, a uno nuevo con ese título. */
  bringTo: (
    id: string,
    from: string,
    places: { section_id: string | null; title: string; items: string[] }[],
  ) => request<Data<Draft>>('POST', `/courses/${id}/bring`, { body: { from, places } }).then(draft),
  hideSection: (id: string, hidden: boolean) =>
    request<Data<Draft>>('PUT', `/sections/${id}/visibility`, { body: { hidden } }).then(draft),
  setPayment: (id: string, body: { part: number; free: boolean }) =>
    request<Data<Draft>>('PUT', `/sections/${id}/payment`, { body }).then(draft),
  setConditions: (id: string, conditions: Conditions | null) =>
    request<Data<Draft>>('PUT', `/sections/${id}/conditions`, { body: { conditions } }).then(draft),
  /** Todo junto o nada. `shown`: si los alumnos ya lo ven. */
  share: (course: string, section_id: string, items: ShareInput[], publish: boolean) =>
    request<Data<Draft> & { shown: boolean }>('POST', `/courses/${course}/share`, {
      body: { section_id, items, publish },
    }).then(({ data: next, shown }) => ({ draft: next, shown })),
  practiceTopics: (course: string, signal: AbortSignal) =>
    request<
      Data<
        { id: string; unit: string; title: string; path?: string; levels: PracticeLevel[] }[]
      > & {
        without_level?: number;
      }
    >('GET', `/courses/${course}/practice-topics`, { signal }).then((found) => ({
      topics: found.data,
      withoutLevel: found.without_level ?? 0,
    })),
  /** Null: el sitio no responde o no dice cómo se llama. */
  linkPreview: (course: string, url: string) =>
    request<Data<LinkPreview | null>>('POST', `/courses/${course}/link-preview`, {
      body: { url },
    }).then(data),
  addItem: (course: string, input: ItemInput) =>
    request<Data<Draft>>('POST', `/courses/${course}/items`, { body: input }).then(draft),
  updateItem: (id: string, input: ItemInput) =>
    request<Data<Draft>>('PUT', `/items/${id}`, { body: input }).then(draft),
  /** Los capítulos de un Word, para revisarlos antes de guardar. */
  readWord: (course: string, file: File) => {
    const body = new FormData();
    body.set('file', file);
    return request<Data<{ chapters: Page[]; images: number }>>(
      'POST',
      `/courses/${course}/form-files/book`,
      { body },
    ).then(data);
  },
  deleteItem: (id: string) => request<Data<Draft>>('DELETE', `/items/${id}`).then(draft),
  moveItem: (id: string, direction: 'up' | 'down') =>
    request<Data<Draft>>('POST', `/items/${id}/move`, { body: { direction } }).then(draft),
  /** Lo lleva a otro lugar, también de otra sección. */
  placeItem: (id: string, section_id: string, position: number) =>
    request<Data<Draft>>('POST', `/items/${id}/move`, { body: { section_id, position } }).then(
      draft,
    ),
  /** `view`: para verlo en la página. */
  fileLinks: (course: string, file: string) =>
    request<Data<{ url: string; view?: string }>>('GET', `/courses/${course}/files/${file}`).then(
      data,
    ),
  fileLink: (course: string, file: string) =>
    courses.fileLinks(course, file).then(({ url }) => url),
  participants: (id: string, signal?: AbortSignal) =>
    request<
      Data<{
        staff: (Person & { role: CourseRole })[];
        /** Solo la administración elige a quienes dictan. */
        can_choose_staff: boolean;
        /** Todos los que están o estuvieron. */
        students: Participant[];
        groups: { id: string; name: string }[];
        in_parts?: InParts;
        /** Alguno de sus certificados se entrega a mano. */
        hands_certificate?: boolean;
        /** Quien espera un cupo, por orden. `told_at`: ya se le avisó y falta que compre. */
        waiting?: {
          id: string;
          first_name: string;
          last_name: string;
          at: string;
          told_at: string | null;
        }[];
      }>
    >('GET', `/courses/${id}/participants`, signal ? { signal } : {}).then(data),
  setStaff: (id: string, person: string, role: CourseRole) =>
    request<undefined>('PUT', `/courses/${id}/staff/${person}`, { body: { role } }),
  dropStaff: (id: string, person: string) =>
    request<undefined>('DELETE', `/courses/${id}/staff/${person}`),
  setDates: (
    id: string,
    student: string,
    body: { starts_on: string | null; ends_on: string | null },
  ) => request<undefined>('PUT', `/courses/${id}/participants/${student}`, { body }),
  enroll: (
    id: string,
    body: ({ student_ids: string[] } | { list: string }) & {
      starts_on?: string | null;
      ends_on?: string | null;
    } & Paying,
  ) => request<Data<AddResult>>('POST', `/courses/${id}/participants`, { body }).then(data),
  unenroll: (id: string, student: string) =>
    request<undefined>('DELETE', `/courses/${id}/participants/${student}`),
  unwait: (id: string, student: string) =>
    request<undefined>('DELETE', `/courses/${id}/waitlist/${student}`),
  destroy: (id: string) => request<undefined>('DELETE', `/courses/${id}`),
  linkGroup: (id: string, group_id: string, paying: Paying = {}) =>
    request<Data<{ added: number }>>('POST', `/courses/${id}/groups`, {
      body: { group_id, ...paying },
    }).then(data),
  unlinkGroup: (id: string, group: string) =>
    request<undefined>('DELETE', `/courses/${id}/groups/${group}`),
  people: (role: 'STUDENT' | 'TEACHER', q: string, signal: AbortSignal) =>
    request<Data<Person[]> & { total?: number }>(
      'GET',
      `/course-people?${new URLSearchParams({ role, q }).toString()}`,
      { signal },
    ).then(listed),
};

export const groups = {
  list: (signal?: AbortSignal) =>
    request<Data<Group[]>>('GET', '/groups', signal ? { signal } : {}).then(data),
  create: (name: string) => request<Data<{ id: string }>>('POST', '/groups', { body: { name } }),
  rename: (id: string, name: string) =>
    request<undefined>('PUT', `/groups/${id}`, { body: { name } }),
  remove: (id: string) => request<undefined>('DELETE', `/groups/${id}`),
  members: (id: string) => request<Data<Person[]>>('GET', `/groups/${id}/members`).then(data),
  add: (id: string, body: ({ student_ids: string[] } | { list: string }) & Paying) =>
    request<Data<AddResult>>('POST', `/groups/${id}/members`, { body }).then(data),
  removeMember: (id: string, student: string) =>
    request<undefined>('DELETE', `/groups/${id}/members/${student}`),
};

/** Un curso lleno donde espera un cupo. `alone`: entra solo cuando le toque. */
export interface Waiting {
  id: string;
  title: string;
  place: number;
  alone: boolean;
}

/** Un curso gratuito que todavía no toma. */
export interface OpenCourse extends WorldLook {
  id: string;
  title: string;
  cover?: Scene | null;
  category?: string | null;
  mode?: CourseMode;
  summary: string | null;
  with_key: boolean;
  /** Por qué hoy no se puede entrar. */
  closed: string | null;
  full: boolean;
}

export const learn = {
  /** Avisos cortos para los niños de kinder, que se les leen en voz alta. */
  spoken: (signal: AbortSignal) =>
    request<{ data: { id: string; text: string }[] }>('GET', '/learn/courses/spoken', {
      signal,
    }).then((r) => r.data),
  list: (signal: AbortSignal) =>
    request<Data<MyCourse[]>>('GET', '/learn/courses', { signal }).then(data),
  /** Con `can_join`, algún curso recibe a quien tenga su clave. */
  mine: (signal: AbortSignal) =>
    request<Data<MyCourse[]> & { can_join?: boolean; waiting?: Waiting[]; open?: OpenCourse[] }>(
      'GET',
      '/learn/courses',
      { signal },
    ),
  join: (key: string) =>
    request<Data<{ id: string }>>('POST', '/learn/courses/join', { body: { key } }).then(data),
  wait: (key: string) =>
    request<Data<Waiting[]>>('POST', '/learn/courses/wait', { body: { key } }).then(data),
  enter: (course: string, key: string) =>
    request<unknown>('POST', `/learn/courses/${course}/enter`, { body: { key } }),
  waitOpen: (course: string) =>
    request<Data<Waiting[]>>('POST', `/learn/courses/${course}/wait`).then(data),
  leaveWait: (course: string) => request<undefined>('DELETE', `/learn/courses/${course}/wait`),
  course: (id: string, signal?: AbortSignal) =>
    request<Data<LearnCourse>>('GET', `/learn/courses/${id}`, signal ? { signal } : {}).then(data),
  classes: (id: string, signal: AbortSignal) =>
    request<Data<{ live: CourseClass[]; week: Block[] }>>('GET', `/learn/courses/${id}/classes`, {
      signal,
    }).then(data),
  people: (id: string, signal: AbortSignal) =>
    request<Data<{ teachers: string[]; students: { name: string; me: boolean }[] }>>(
      'GET',
      `/learn/courses/${id}/people`,
      { signal },
    ).then(data),
  /** Docentes y compañeros de todos sus cursos. */
  find: (q: string, signal: AbortSignal) =>
    request<Data<{ name: string; teacher: boolean; course: string; course_id: string }[]>>(
      'GET',
      `/learn/people?${new URLSearchParams({ q }).toString()}`,
      { signal },
    ).then(data),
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
