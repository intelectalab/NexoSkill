import type { Picks } from '../live/api';
import type { FileInfo } from '../files';
import { request } from '../http';
import type { ActivityQuestion, Result } from '../questions/api';
import type { Picked } from '../questions/QuestionPicker';

export type SharedType =
  'FORUM' | 'WALL' | 'CHOICE' | 'SURVEY' | 'GLOSSARY' | 'VIDEO' | 'LIVE' | 'GAME';

const sharedTypes: string[] = [
  'FORUM',
  'WALL',
  'CHOICE',
  'SURVEY',
  'GLOSSARY',
  'VIDEO',
  'LIVE',
  'GAME',
];
export const isShared = (type: string): type is SharedType => sharedTypes.includes(type);

export interface VideoSource {
  provider: 'YOUTUBE' | 'VIMEO' | 'BUNNY' | 'FILE';
  ref: string;
  library: string | null;
  hash: string | null;
  /** Subido aquí: ningún otro sitio se entera de la visita. */
  own?: boolean;
}

export type SurveyKind =
  | 'ONE'
  | 'MANY'
  | 'SCALE'
  | 'STARS'
  | 'YESNO'
  | 'NPS'
  | 'TABLE'
  | 'ORDER'
  | 'SHORT'
  | 'TEXT'
  | 'DATE'
  | 'FILE';
/** Solo se pregunta según lo que respondió en una anterior. */
export interface Condition {
  question: string;
  op: 'IS' | 'MIN' | 'MAX';
  value: string | number;
}
export interface SurveyQuestion {
  id?: string;
  kind: SurveyKind;
  text: string;
  required: boolean;
  options: { id?: string; text: string }[];
  /** Las afirmaciones de una tabla. */
  rows?: { id?: string; text: string }[];
  hidden?: boolean;
  /** Empieza una página nueva. */
  page?: boolean;
  if?: Condition | null;
}
export interface PauseSettings {
  id?: string;
  /** En el formulario es «1:30». */
  at: number | string | null;
  kind: 'QUESTION' | 'NOTE';
  question_id: string | null;
  question?: Picked | null;
  text: string;
  required: boolean;
  rewind: number | string | null;
}

/** OPEN: cada quien abre un tema · ONE: una sola conversación · QA: preguntas y respuestas. */
export type ForumMode = 'OPEN' | 'ONE' | 'QA';
export interface Word {
  term: string;
  meaning: string;
  category?: string | null;
}

export type WallAccepts = 'ALL' | 'PHOTOS' | 'TEXT';

/** Lo que arma el docente. */
export interface SharedSettings {
  FORUM: {
    text: string;
    attach: boolean;
    mode?: ForumMode;
    /** Participar antes de leer a los demás. */
    first?: boolean;
    complete?: 'POST' | 'BOTH';
    /** TEACHER: su docente le pone una nota a cada uno. */
    policy?: 'NONE' | 'TEACHER';
    weight?: number | '' | null;
  };
  WALL: {
    text: string;
    review: boolean;
    social?: boolean;
    /** Qué se puede publicar. */
    accepts?: WallAccepts;
    columns?: { id?: string; label: string }[];
    /** Quién pasa una publicación a otra columna. */
    move?: 'TEACHER' | 'AUTHOR';
  };
  GLOSSARY: {
    text: string;
    learners_add: boolean;
    review: boolean;
    categories?: string[];
    /** Entran al glosario al publicar. */
    words?: Word[];
  };
  CHOICE: {
    text: string;
    results: 'AFTER' | 'CLOSED' | 'NEVER';
    change?: boolean;
    options: { id?: string; label: string; capacity: number | '' | null }[];
  };
  SURVEY: {
    text: string;
    anonymous: boolean;
    /** Puede cambiar su respuesta hasta el cierre. */
    change?: boolean;
    /** Cuándo ve los resultados quien responde. */
    results?: 'NEVER' | 'ANSWERED' | 'CLOSED';
    questions: SurveyQuestion[];
  };
  VIDEO: {
    text: string;
    url: string;
    /** El video subido aquí, en lugar de un enlace. */
    file_id?: string | null;
    file?: FileInfo | null;
    no_skip: boolean;
    /** Cuánto hay que ver, en porcentaje. Null: hasta el final. */
    min?: number | null;
    /** Subtítulos en WebVTT. */
    captions?: string | null;
    duration: number | null;
    pauses: PauseSettings[];
  };
  LIVE: {
    text: string;
    url: string;
    starts_at: string | null;
    minutes: number | '';
    recording_url: string | null;
    cancelled: boolean;
  };
  /** En clase, las preguntas se eligen al abrirla. Programada, aquí: `add` es lo que se está eligiendo. */
  GAME: {
    text: string;
    mode?: 'CLASS' | 'SCHEDULED';
    seconds?: number;
    questions?: { id: string; kind: string; stem: string }[];
    add?: Picks;
  };
}
export type AnySettings = SharedSettings[SharedType];

export interface Author {
  name: string;
  staff: boolean;
  me: boolean;
}
export interface TopicRow {
  id: string;
  /** Null en una sola conversación, donde viene lo escrito. */
  title: string | null;
  body?: string;
  solved?: boolean;
  author: Author | null;
  at: string;
  pinned: boolean;
  locked: boolean;
  hidden: boolean;
  replies: number;
  last_at: string | null;
}
export interface ForumState {
  text: string;
  mode?: ForumMode;
  complete?: 'POST' | 'BOTH';
  must_post?: boolean;
  graded?: boolean;
  attach: boolean;
  open: boolean;
  staff: boolean;
  more: boolean;
  topics: TopicRow[];
}
export interface Post {
  id: string;
  body: string;
  author: Author | null;
  at: string;
  edited: boolean;
  hidden: boolean;
  can_edit: boolean;
}
export interface TopicState extends Post {
  title: string | null;
  mode?: ForumMode;
  /** La respuesta que resolvió la duda. */
  answer?: string | null;
  can_solve?: boolean;
  pinned: boolean;
  locked: boolean;
  files: FileInfo[];
  likes: number;
  liked: boolean;
  staff: boolean;
  open: boolean;
  replies: Post[];
  /** Cuántas hay, aunque lleguen las últimas. */
  replies_total?: number;
}
export interface WallPost {
  id: string;
  body: string;
  author: Author | null;
  at: string;
  pending: boolean;
  files: FileInfo[];
  likes: number;
  liked: boolean;
  can_delete: boolean;
  column?: string | null;
  comments?: number;
}
export interface WallState {
  text: string;
  review: boolean;
  accepts?: WallAccepts;
  columns?: { id: string; label: string }[];
  /** Cuáles puede pasar a otra columna: todas, las suyas o ninguna. */
  can_move?: 'ALL' | 'OWN' | 'NONE';
  likes?: boolean;
  comments?: boolean;
  open: boolean;
  staff: boolean;
  more: boolean;
  posts: WallPost[];
}
export interface GlossaryState {
  text: string;
  review: boolean;
  staff: boolean;
  can_add: boolean;
  categories?: string[];
  /** Cuántas palabras hay, aunque lleguen las primeras. */
  total?: number;
  entries: {
    id: string;
    term: string;
    meaning: string;
    category?: string | null;
    image?: FileInfo | null;
    author: Author | null;
    pending: boolean;
    can_delete: boolean;
  }[];
}
export interface ChoiceState {
  text: string;
  results: 'AFTER' | 'CLOSED' | 'NEVER';
  change?: boolean;
  staff: boolean;
  open: boolean;
  mine: string | null;
  options: {
    id: string;
    label: string;
    capacity: number | null;
    full: boolean;
    votes: number | null;
    voters?: string[];
  }[];
}
export type SurveyAnswer = string | number | string[] | Record<string, number>;
export interface SurveyResult {
  id: string;
  answers: number;
  counts?: number[];
  average?: number | null;
  /** De cada 100, cuántos marcaron 9 o 10. */
  recommend?: number | null;
  rows?: { average: number | null; counts: number[] }[];
  /** En qué lugar queda cada opción, en promedio. */
  places?: (number | null)[];
  texts?: { text: string; name: string | null }[];
  files?: (FileInfo & { by: string | null })[];
}
export type AskedQuestion = Omit<SurveyQuestion, 'id' | 'options' | 'rows'> & {
  id: string;
  options: { id: string; text: string }[];
  rows?: { id: string; text: string }[];
};
export interface SurveyState {
  text: string;
  anonymous: boolean;
  staff: boolean;
  questions: AskedQuestion[];
  /** Para el alumno, si ya respondió. Para el docente, cuántos. */
  answered: boolean | number;
  open?: boolean;
  students?: number;
  waiting?: number;
  results?: SurveyResult[];
  /** Cuántos respondieron, cuando los resultados se muestran a los alumnos. */
  total?: number;
  shares?: 'NEVER' | 'ANSWERED' | 'CLOSED';
  can_change?: boolean;
  mine?: Record<string, SurveyAnswer>;
  mine_files?: FileInfo[];
}
export interface CommentsState {
  open: boolean;
  /** Cuántos hay, aunque lleguen los últimos. */
  total?: number;
  comments: { id: string; body: string; at: string; author: Author | null; can_delete: boolean }[];
}
export interface ClassState {
  text: string;
  staff: boolean;
  starts_at: string;
  minutes: number;
  provider: 'ZOOM' | 'MEET' | 'TEAMS' | 'OTHER';
  cancelled: boolean;
  state: 'SOON' | 'OPEN' | 'ENDED';
  opens_in: number;
  recording: boolean;
  joined?: { name: string; at: string }[];
}
export interface Pause {
  id: string;
  at: number;
  kind: 'QUESTION' | 'NOTE';
  text: string;
  required: boolean;
  rewind: number | null;
  question: ActivityQuestion | null;
}
export interface VideoState {
  text: string;
  source: VideoSource;
  no_skip: boolean;
  captions?: string | null;
  min?: number | null;
  /** Si pide una nota: con cuánto se completa y su mejor resultado, de 0 a 100. */
  pass?: { needed: number; got: number | null } | null;
  open: boolean;
  last: number;
  max: number;
  ended: boolean;
  pauses: Pause[];
}

/** Dónde está: «/courses/…/forum/…» */
export type Room = string;
export const roomOf = (
  kind: 'forum' | 'wall' | 'glossary' | 'choice' | 'survey' | 'class' | 'video' | 'comments',
  courseId: string,
  itemId: string,
): Room => `/courses/${courseId}/${kind}/${itemId}`;

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

export const read = <T>(path: string, signal?: AbortSignal) =>
  request<Data<T>>('GET', path, signal ? { signal } : {}).then(data);
export const send = <T>(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: object) =>
  request<Data<T>>(method, path, body ? { body } : {}).then(data);
export const act = (method: 'POST' | 'PUT' | 'DELETE', path: string, body?: object) =>
  request<undefined>(method, path, body ? { body } : {});

export const upload = (room: Room, file: File) => {
  const body = new FormData();
  body.set('file', file);
  return request<Data<FileInfo>>('POST', `${room}/files`, { body }).then(data);
};

/** Una lista que viene de un Excel. No guarda nada: vuelve al formulario. */
export const readList = <T>(kind: 'survey' | 'glossary', course: string, file: File) => {
  const body = new FormData();
  body.set('file', file);
  return request<Data<T[]>>('POST', `/courses/${course}/form-files/${kind}`, { body }).then(data);
};

export const video = {
  again: (room: Room) => send<VideoState>('POST', `${room}/again`),
  progress: (room: Room, second: number, ended: boolean) =>
    send<{ done: boolean }>('PUT', `${room}/progress`, { second, ended }),
  answer: (room: Room, pause: string, key: string, response: unknown) =>
    send<{ result: Result; done: boolean }>('POST', `${room}/pauses/${pause}`, { key, response }),
  record: (room: Room, pause: string, audio: Blob) => {
    const body = new FormData();
    body.set('file', audio, 'grabacion');
    return request<Data<{ id: string }>>('POST', `${room}/pauses/${pause}/recording`, {
      body,
    }).then((d) => d.data.id);
  },
};
