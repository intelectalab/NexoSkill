import type { FileInfo } from '../files';
import { request } from '../http';
import type { ActivityQuestion, Result } from '../questions/api';
import type { Picked } from '../questions/QuestionPicker';

export type SharedType = 'FORUM' | 'WALL' | 'CHOICE' | 'SURVEY' | 'GLOSSARY' | 'VIDEO' | 'LIVE';

const sharedTypes: string[] = ['FORUM', 'WALL', 'CHOICE', 'SURVEY', 'GLOSSARY', 'VIDEO', 'LIVE'];
export const isShared = (type: string): type is SharedType => sharedTypes.includes(type);

export interface VideoSource {
  provider: 'YOUTUBE' | 'VIMEO' | 'BUNNY' | 'FILE';
  ref: string;
  library: string | null;
  hash: string | null;
}

export type SurveyKind = 'ONE' | 'MANY' | 'SCALE' | 'TEXT';
export interface SurveyQuestion {
  id?: string;
  kind: SurveyKind;
  text: string;
  required: boolean;
  options: { id?: string; text: string }[];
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

/** Lo que arma el docente. */
export interface SharedSettings {
  FORUM: { text: string; attach: boolean };
  WALL: { text: string; review: boolean };
  GLOSSARY: { text: string; learners_add: boolean; review: boolean };
  CHOICE: {
    text: string;
    results: 'AFTER' | 'NEVER';
    options: { id?: string; label: string; capacity: number | '' | null }[];
  };
  SURVEY: { text: string; anonymous: boolean; questions: SurveyQuestion[] };
  VIDEO: {
    text: string;
    url: string;
    no_skip: boolean;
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
}
export type AnySettings = SharedSettings[SharedType];

export interface Author {
  name: string;
  staff: boolean;
  me: boolean;
}
export interface TopicRow {
  id: string;
  title: string;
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
  title: string;
  pinned: boolean;
  locked: boolean;
  files: FileInfo[];
  likes: number;
  liked: boolean;
  staff: boolean;
  open: boolean;
  replies: Post[];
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
}
export interface WallState {
  text: string;
  review: boolean;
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
  entries: {
    id: string;
    term: string;
    meaning: string;
    author: Author | null;
    pending: boolean;
    can_delete: boolean;
  }[];
}
export interface ChoiceState {
  text: string;
  results: 'AFTER' | 'NEVER';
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
export type SurveyAnswer = string | number | string[];
export interface SurveyState {
  text: string;
  anonymous: boolean;
  staff: boolean;
  questions: (SurveyQuestion & { id: string; options: { id: string; text: string }[] })[];
  /** Para el alumno, si ya respondió. Para el docente, cuántos. */
  answered: boolean | number;
  open?: boolean;
  students?: number;
  waiting?: number;
  results?: {
    id: string;
    answers: number;
    counts?: number[];
    average?: number | null;
    texts?: { text: string; name: string | null }[];
  }[];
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
  open: boolean;
  last: number;
  max: number;
  ended: boolean;
  pauses: Pause[];
}

/** Dónde está: «/courses/…/forum/…» */
export type Room = string;
export const roomOf = (
  kind: 'forum' | 'wall' | 'glossary' | 'choice' | 'survey' | 'class' | 'video',
  courseId: string,
  itemId: string,
): Room => `/courses/${courseId}/${kind}/${itemId}`;

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

export const read = <T>(path: string, signal?: AbortSignal) =>
  request<Data<T>>('GET', path, signal ? { signal } : {}).then(data);
export const send = <T>(method: 'POST' | 'PUT', path: string, body: object) =>
  request<Data<T>>(method, path, { body }).then(data);
export const act = (method: 'POST' | 'PUT' | 'DELETE', path: string, body?: object) =>
  request<undefined>(method, path, body ? { body } : {});

export const upload = (room: Room, file: File) => {
  const body = new FormData();
  body.set('file', file);
  return request<Data<FileInfo>>('POST', `${room}/files`, { body }).then(data);
};

export const video = {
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
