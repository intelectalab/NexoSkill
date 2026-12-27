import { request } from '../http';

export type Length = 'SHORT' | 'MEDIUM' | 'LONG';
export interface CourseBrief {
  title: string;
  audience: string;
  level: number;
  count: number;
  length: Length;
  /** Por tema. */
  questions: number;
  material: string;
}
export interface CourseTopic {
  title: string;
  aim: string;
  state: 'WAITING' | 'WRITING' | 'DONE' | 'FAILED';
  problem: string | null;
  questions: number;
  discarded: number;
}
/** El curso con IA que esta persona tiene a medias. */
export interface CourseDraft {
  id: string;
  title: string;
  summary: string;
  example: boolean;
  brief: Omit<CourseBrief, 'title'>;
  stage: 'OUTLINING' | 'FAILED' | 'TOPICS' | 'WRITING';
  problem: string | null;
  topics: CourseTopic[];
}
export interface TopicEdit {
  title: string;
  aim: string;
  /** Cuál era, contando desde 1. Null: la persona lo agregó. */
  from: number | null;
}

/** Como la escribió la IA: así se corrige. */
export type RawQuestion = {
  /** Cuál es, mientras se corrige: quitar una no confunde a las demás. */
  at?: number;
  doubt?: string | null;
  explanation: string;
} & (
  | {
      kind: 'single' | 'multi';
      stem: string;
      options: { text: string; correct: boolean; why: string }[];
    }
  | { kind: 'tf'; statement: string; value: boolean }
);
export type ReviewItem = { id: string; title: string; section: string } & (
  { kind: 'LESSON'; text: string } | { kind: 'QUIZ'; checked: boolean; questions: RawQuestion[] }
);

interface Data<T> {
  data: T;
}
const only = <T>({ data }: Data<T>) => data;
const draft = (path: string, body?: unknown) =>
  request<Data<CourseDraft>>('POST', `/ai/course${path}`, body === undefined ? {} : { body }).then(
    only,
  );

export const aiCourses = {
  mine: (signal?: AbortSignal) =>
    request<Data<CourseDraft | null>>('GET', '/ai/course', signal ? { signal } : {}).then(only),
  /** La misma `key` dos veces es el mismo pedido. */
  start: (key: string, brief: CourseBrief) => draft('', { key, ...brief }),
  example: () => draft('/example'),
  write: (title: string, topics: TopicEdit[]) => draft('/write', { title, topics }),
  retry: () => draft('/retry'),
  finish: () =>
    request<Data<{ course_id: string }>>('POST', '/ai/course/finish').then(
      ({ data }) => data.course_id,
    ),
  waiting: (course: string, signal?: AbortSignal) =>
    request<Data<ReviewItem[]>>(
      'GET',
      `/ai/courses/${course}/review`,
      signal ? { signal } : {},
    ).then(only),
  approve: (item: ReviewItem) =>
    request<undefined>('POST', `/ai/review/${item.id}`, {
      body:
        item.kind === 'LESSON'
          ? { title: item.title, text: item.text }
          : { title: item.title, questions: item.questions },
    }),
  discard: (id: string) => request<undefined>('DELETE', `/ai/review/${id}`),
};
