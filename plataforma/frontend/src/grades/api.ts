import type { Person } from '../courses/api';
import type { FileInfo } from '../files';
import { request } from '../http';
import type { Board as GameBoard, Played, Prompt, Result, Review } from '../questions/api';
import type { Layout, Style } from '../questions/presentation';
import type { Picked } from '../questions/QuestionPicker';

/* Lo que configura el docente en un cuestionario o una tarea */
export interface QuizSettings {
  weight: number | '';
  questions: (Picked & { points: number | '' })[];
  minutes: number | '' | null;
  attempts: number | '';
  policy: 'BEST' | 'AVERAGE' | 'LAST' | 'FIRST';
  shuffle: boolean;
  answers: 'END' | 'CLOSE' | 'NEVER';
  picks: RandomPick[];
  behaviour: 'DEFERRED' | 'IMMEDIATE' | 'INTERACTIVE';
  per_page: number | '';
  sequential: boolean;
  /** Un borrador de antes no trae estos tres. */
  layout?: Layout;
  style?: Style;
  /** Solo si va de una en una y sin volver. */
  question_seconds?: number | '' | null;
  expired: 'SUBMIT' | 'GRACE' | 'DISCARD';
  grace: number | '' | null;
  /** Minutos entre un intento y otro. */
  delay: number | '';
  wrong_penalty: number | '';
  partial: boolean;
  bands: { from: number | ''; text: string }[];
  has_code: boolean;
  /** Solo se envía: la que ya hay nunca se devuelve. */
  code?: string;
  networks: string[];
  max_exits: number | '' | null;
}
/** Preguntas al azar de un tema. */
interface RandomPick {
  topic: string;
  /** Solo de esa categoría, sin las que tiene dentro. */
  subs?: boolean;
  level: number | null;
  count: number | '';
  points: number | '';
}
/** Con qué reglas se rinde un intento. */
export interface ExamRules {
  behaviour: QuizSettings['behaviour'];
  per_page: number;
  sequential: boolean;
  expired: QuizSettings['expired'];
  wrong_penalty: number;
  partial: boolean;
  max_exits: number | null;
  layout?: Layout;
  style?: Style;
  question_seconds?: number | null;
}
export type EndReason = 'SUBMITTED' | 'TIME' | 'TEACHER' | 'EXITS' | 'DISCARDED';
export type WorkType = 'PDF' | 'IMAGE' | 'WORD' | 'EXCEL' | 'ZIP';
/** Una frase, o un criterio con niveles que suman puntos. */
export type Criterion = string | { name: string; levels: Level[] };
export interface Level {
  label: string;
  points: number | '';
}
/** Lo que se marcó al calificar, como estaba la rúbrica ese día. */
export interface Mark {
  name: string;
  met: boolean;
  levels: Level[];
  chosen: number | null;
}
export interface TaskSettings {
  weight: number | '';
  text: string;
  due_at: string | null;
  late: 'NO' | 'YES' | 'PENALTY';
  penalty: number | '';
  allow_text: boolean;
  allow_file: boolean;
  types: WorkType[];
  max_files: number | '';
  max_mb: number | '';
  criteria: Criterion[];
  /** Entrega uno y vale para todo su grupo. */
  by_team: boolean;
  /** Las guías que adjunta el docente. */
  files: FileInfo[];
}

/* El cuestionario, para el alumno */
export interface QuizCover {
  questions: number;
  minutes: number | null;
  policy: QuizSettings['policy'];
  attempts_max: number;
  attempts_left: number;
  answers: QuizSettings['answers'];
  closes_at: string | null;
  closed: boolean;
  /** El intento a medias. */
  open: string | null;
  percent: number | null;
  /** Lo que su docente quiso decir según la nota. */
  message: string | null;
  rules: ExamRules & { grace: number | null; extra: boolean };
  needs_code: boolean;
  outside: boolean;
  next_at: string | null;
  attempts: {
    id: string;
    number: number;
    finished_at: string;
    reason: EndReason;
    percent: number | null;
  }[];
}
export interface QuizQuestion {
  id: string;
  kind: string;
  points: number;
  position: number;
  prompt: Prompt;
  response: unknown;
  answered: boolean;
  /** Por qué lo guardado todavía no sirve: faltan palabras, por ejemplo. */
  problem: string | null;
  /** Solo en los juegos. */
  board?: GameBoard;
  result?: Result | null;
  review?: Review | null;
}
export interface QuizAttempt {
  id: string;
  number: number;
  running: boolean;
  reason: EndReason | null;
  answers_shown: boolean;
  answers: QuizSettings['answers'];
  percent: number | null;
  message?: string | null;
  seconds_left: number | null;
  /** Lo que queda para la pregunta en la que está, si cada una tiene su tiempo. */
  question_left?: number | null;
  /** Ya no responde: solo le queda entregar. */
  grace: boolean;
  rules: ExamRules;
  /** En cuál va, si no puede volver. */
  page: number | null;
  exits: number;
  total: number;
  questions: QuizQuestion[];
}
export interface Saved {
  answered: boolean;
  problem: string | null;
  seconds_left: number | null;
}

/* La tarea, para el alumno */
export interface LearnerTask extends Omit<TaskSettings, 'weight'> {
  can_submit: boolean;
  is_late: boolean;
  /** Su docente le dio más plazo que a los demás. */
  extended: boolean;
  team: Named | null;
  work: {
    status: WorkStatus;
    text: string;
    files: FileInfo[];
    submitted_at: string | null;
    late_days: number;
    feedback: string | null;
    marks: Mark[];
    grade: string | null;
    without_penalty: string | null;
  } | null;
}
export interface Named {
  name: string;
  members: string[];
}
export type WorkStatus = 'DRAFT' | 'SUBMITTED' | 'RETURNED' | 'GRADED';

/* Las notas del alumno */
export interface Final {
  shown: string;
  percent: number;
  passes: boolean;
}
export interface MyCourse {
  id: string;
  title: string;
  graded: number;
  total: number;
  final: Final | null;
}
export type CellState = 'NONE' | 'OPEN' | 'REVIEW' | 'RETURNED' | 'DONE';
export interface MyGrades {
  id: string;
  title: string;
  final: Final | null;
  zero: boolean;
  pass: string;
  needed: { state: 'NONE' | 'SURE' | 'NEEDS' | 'IMPOSSIBLE'; grade: string | null };
  items: {
    id: string;
    type: 'QUIZ' | 'TASK' | 'SCORM' | 'EXTERNAL' | 'FORUM' | 'ATTENDANCE';
    title: string;
    group: string | null;
    share: number;
    substitute: boolean;
    state: CellState;
    grade: string | null;
    note: 'REPLACED' | 'DROPPED' | null;
  }[];
}

/* Lo que califica el docente */
export interface Pending {
  id: string;
  kind: 'TASK' | 'ANSWERS' | 'FORUM';
  at: string;
  late_days: number;
  answers: number | null;
  item_id: string;
  team: string | null;
  course: { id: string; title: string };
  title: string;
  student: Person | null;
}
export interface ShownScale {
  letters: string[];
  max: number | null;
  pass: string;
  bands?: { label: string; from: number }[];
  decimals?: number;
}
export interface Work {
  id: string;
  item_id: string;
  team: Named | null;
  title: string;
  student: Person | null;
  status: WorkStatus;
  text: string;
  files: FileInfo[];
  submitted_at: string;
  late_days: number;
  penalty: number;
  instructions: string;
  criteria: Criterion[];
  marks: Mark[];
  feedback: string;
  grade: string;
  final: string | null;
  scale: ShownScale;
}
export interface AnswerReview {
  id: string;
  title: string | null;
  student: Person | null;
  attempt: number;
  at: string;
  percent: number | null;
  answers: {
    id: string;
    kind: string;
    prompt: Prompt;
    response: Record<string, unknown>;
    model: string;
    max: number;
    released: boolean;
    points: number | null;
    comment: string;
    criteria: { id: string; text: string; points: number; met: boolean }[];
  }[];
}

export interface Cell {
  shown: string | null;
  input: string;
  passes: boolean;
  state: CellState;
  changed: boolean;
}
export interface Book {
  published: boolean;
  scale: ShownScale | null;
  items: {
    id: string;
    type: 'QUIZ' | 'TASK' | 'SCORM' | 'EXTERNAL' | 'FORUM' | 'ATTENDANCE';
    title: string;
    share: number;
    substitute: boolean;
  }[];
  students: (Person & {
    final: { shown: string; passes: boolean } | null;
    cells: Record<string, Cell>;
    notes: Record<string, 'REPLACED' | 'DROPPED'>;
  })[];
}
/** Un foro con nota: quién escribió y qué nota tiene. */
export interface ForumBoard {
  scale: ShownScale;
  people: {
    id: string;
    name: string;
    messages: number;
    state: CellState;
    grade: string | null;
    /** Cambiada a mano en el libro: manda sobre esta. */
    changed: boolean;
  }[];
}
export interface ForumWork {
  id: string;
  grade: string;
  feedback: string;
  messages: { topic: string; title: string | null; body: string; at: string; reply: boolean }[];
}
export interface Change {
  at: string;
  by: string;
  reason: string;
  from: string | null;
  to: string | null;
}

export interface WeightItem {
  id: string;
  type: 'QUIZ' | 'TASK' | 'SCORM' | 'EXTERNAL' | 'FORUM';
  title: string;
  weight: number | '';
  group: string | null;
  substitute: boolean;
  replaces: string | null;
}
export interface WeightGroup {
  id: string;
  name: string;
  weight: number | '';
  drop_lowest: number | '';
}
/** La columna de asistencia: cuánto pesa y cuánto vale cada marca. */
export interface AttendanceWorth {
  weight: number | '';
  group: string | null;
  present: number | '';
  late: number | '';
  absent: number | '';
}
export interface Weights {
  /** Null: no cuenta para la nota. */
  attendance?: AttendanceWorth | null;
  mode: 'SINGLE' | 'GROUPED';
  pending: 'EXCLUDE' | 'ZERO';
  round: boolean;
  scale_id: string | null;
  groups: WeightGroup[];
  items: WeightItem[];
  substitute_rule: 'LOWEST' | 'FIXED';
  can_set_substitute: boolean;
}
export interface Scale {
  id: string;
  name: string;
  kind: 'POINTS' | 'LETTERS';
  default: boolean;
  max: number | null;
  decimals: number;
  bands: { label: string; from: number }[];
  pass: string;
}
export interface Scales {
  scales: Scale[];
  substitute_rule: 'LOWEST' | 'FIXED';
  teachers_set_substitute: boolean;
}

type Data<T> = { data: T };
const get = <T>(path: string, signal?: AbortSignal) =>
  request<Data<T>>('GET', path, signal ? { signal } : {}).then((r) => r.data);
const send = <T>(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) =>
  request<Data<T>>(method, path, { body }).then((r) => r.data);
const upload = <T>(path: string, file: Blob, name: string) => {
  const body = new FormData();
  body.set('file', file, name);
  return send<T>('POST', path, body);
};

export const quiz = {
  cover: (course: string, item: string, signal?: AbortSignal) =>
    get<QuizCover>(`/learn/courses/${course}/quizzes/${item}`, signal),
  start: (course: string, item: string, code: string | null) =>
    send<QuizAttempt>('POST', `/learn/courses/${course}/quizzes/${item}/attempts`, { code }),
  attempt: (course: string, item: string, id: string) =>
    get<QuizAttempt>(`/learn/courses/${course}/quizzes/${item}/attempts/${id}`),
  save: (attempt: string, question: string, response: unknown) =>
    send<Saved>('PUT', `/quiz-attempts/${attempt}/questions/${question}`, { response }),
  record: (attempt: string, question: string, audio: Blob) =>
    upload<{ id: string }>(
      `/quiz-attempts/${attempt}/questions/${question}/recording`,
      audio,
      'grabacion',
    ).then((r) => r.id),
  finish: (attempt: string) => request<undefined>('POST', `/quiz-attempts/${attempt}/finish`),
  check: (attempt: string, question: string, key: string, response: unknown) =>
    send<Result>('POST', `/quiz-attempts/${attempt}/questions/${question}/check`, {
      key,
      response,
    }),
  move: (attempt: string, question: string, turn: number, move: object) =>
    send<Played>('POST', `/quiz-attempts/${attempt}/questions/${question}/move`, { turn, move }),
  advance: (attempt: string, from: number) =>
    request<undefined>('POST', `/quiz-attempts/${attempt}/advance`, { body: { from } }),
  note: (attempt: string, kind: ExamEvent['kind'], ago: number) =>
    send<{ exits: number; finished: boolean }>('POST', `/quiz-attempts/${attempt}/events`, {
      kind,
      ago,
    }),
};

export interface ExamEvent {
  kind: 'LEFT' | 'BACK' | 'OFFLINE' | 'ONLINE' | 'SENT';
  at: string;
}
export interface ExamTopic {
  id: string;
  parent?: string | null;
  unit: string;
  title: string;
  depth?: number;
  /** Es del banco del curso; si no, del general. */
  course: boolean;
  /** Cuántas preguntas propias hay por nivel. El 0: las que no tienen. */
  counts: Record<string, number>;
}
export interface ExamPerson {
  id: string;
  name: string;
  attempts: number;
  exception: {
    extra_percent: number;
    extra_attempts: number;
    closes_at: string | null;
    reason: string | null;
  } | null;
  last: {
    id: string;
    number: number;
    status: 'IN_PROGRESS' | 'IN_REVIEW' | 'FINISHED' | 'EXPIRED' | 'VOIDED';
    reason: EndReason | null;
    finished_at: string | null;
    percent: number | null;
    answered: number;
    total: number;
    seconds_left: number | null;
    exits: number;
    cuts: number;
  } | null;
}
export interface ExamState {
  opens_at: string | null;
  closes_at: string | null;
  minutes: number | null;
  question_seconds?: number | null;
  attempts: number;
  has_code: boolean;
  max_exits: number | null;
  students: ExamPerson[];
}
export interface ExamAnalysis {
  enough: number;
  questions: {
    id: string;
    kind: string;
    stem: string;
    answers: number;
    wrong: number;
    right: number | null;
    tells: number | null;
    chosen: { text: string; percent: number } | null;
  }[];
}
const examAt = (course: string, item: string) => `/courses/${course}/exams/${item}`;
export const exam = {
  /** `games`: se corrige al momento, así que también cuentan los juegos. */
  topics: (course: string, games: boolean, signal?: AbortSignal) =>
    get<ExamTopic[]>(`/courses/${course}/exam-topics${games ? '?games=1' : ''}`, signal),
  get: (course: string, item: string, signal?: AbortSignal) =>
    get<ExamState>(examAt(course, item), signal),
  analysis: (course: string, item: string, signal?: AbortSignal) =>
    get<ExamAnalysis>(`${examAt(course, item)}/analysis`, signal),
  except: (
    course: string,
    item: string,
    body: {
      student_ids: string[];
      extra_percent: number;
      extra_attempts: number;
      closes_at: string | null;
      reason: string;
    },
  ) => send<ExamState>('PUT', `${examAt(course, item)}/exceptions`, body),
  code: (course: string, item: string, code: string | null) =>
    send<ExamState>('PUT', `${examAt(course, item)}/code`, { code }),
  events: (course: string, item: string, attempt: string, signal?: AbortSignal) =>
    get<ExamEvent[]>(`${examAt(course, item)}/attempts/${attempt}/events`, signal),
  close: (course: string, item: string, attempt: string, reason: string) =>
    send<ExamState>('POST', `${examAt(course, item)}/attempts/${attempt}/close`, { reason }),
};

export const task = {
  get: (course: string, item: string, signal?: AbortSignal) =>
    get<LearnerTask>(`/learn/courses/${course}/tasks/${item}`, signal),
  save: (
    course: string,
    item: string,
    body: { text: string; file_ids: string[]; submit: boolean },
  ) => send<LearnerTask>('PUT', `/learn/courses/${course}/tasks/${item}`, body),
  upload: (course: string, item: string, file: File) =>
    upload<FileInfo>(`/learn/courses/${course}/tasks/${item}/files`, file, file.name),
};

export interface Team {
  name: string;
  members: string[];
}
export interface Board {
  due_at: string | null;
  by_team: boolean;
  late: TaskSettings['late'];
  students: {
    id: string;
    name: string;
    status: WorkStatus | null;
    late_days: number;
    /** Null: no entregó. */
    work_id: string | null;
    extension: { due_at: string; reason: string | null } | null;
  }[];
  teams: Team[];
}
const boardOf = (course: string, item: string) => `/courses/${course}/tasks/${item}`;
export const taskBoard = {
  get: (course: string, item: string, signal: AbortSignal) =>
    get<Board>(boardOf(course, item), signal),
  extend: (
    course: string,
    item: string,
    body: { student_ids: string[]; due_at: string | null; reason: string },
  ) => send<Board>('PUT', `${boardOf(course, item)}/extensions`, body),
  group: (course: string, item: string, teams: Team[]) =>
    send<Board>('PUT', `${boardOf(course, item)}/teams`, { teams }),
};

/** Les escribe a quienes todavía no entregan. */
export const writeToMissing = (course: string, item: string, text: string) =>
  send<{ sent: number }>('POST', `/courses/${course}/items/${item}/missing`, { text });

export const mine = {
  list: (signal: AbortSignal) => get<MyCourse[]>('/learn/grades', signal),
  course: (id: string, signal: AbortSignal) => get<MyGrades>(`/learn/courses/${id}/grades`, signal),
};

export const grading = {
  queue: (signal?: AbortSignal) => get<Pending[]>('/to-grade', signal),
  work: (id: string, signal: AbortSignal) => get<Work>(`/task-works/${id}`, signal),
  comments: (signal: AbortSignal) => get<string[]>('/task-comments', signal),
  gradeWork: (
    id: string,
    body: { grade: string; feedback: string; met: number[]; levels: Record<number, number> },
  ) => send<Work>('POST', `/task-works/${id}/grade`, body),
  returnWork: (id: string, feedback: string) =>
    send<Work>('POST', `/task-works/${id}/return`, { feedback }),
  answers: (id: string, signal: AbortSignal) => get<AnswerReview>(`/answer-reviews/${id}`, signal),
  gradeAnswers: (
    id: string,
    body: {
      reason: string;
      answers: { id: string; points: number | ''; comment: string; met: string[] }[];
    },
  ) => send<AnswerReview>('POST', `/answer-reviews/${id}`, body),
  recording: (file: string) => get<{ url: string }>(`/recordings/${file}`).then((r) => r.url),
  book: (course: string, signal: AbortSignal) => get<Book>(`/courses/${course}/grades`, signal),
  change: (
    course: string,
    student: string,
    item: string,
    body: { grade: string; reason: string },
  ) => send<Book>('PUT', `/courses/${course}/grades/${student}/${item}`, body),
  history: (course: string, student: string, item: string, signal: AbortSignal) =>
    get<Change[]>(`/courses/${course}/grades/${student}/${item}/history`, signal),
  weights: (course: string, signal: AbortSignal) =>
    get<Weights>(`/courses/${course}/weights`, signal),
  saveWeights: (course: string, body: Weights) =>
    send<Weights>('PUT', `/courses/${course}/weights`, body),
  preview: (course: string, body: Weights) =>
    send<{ students: number }>('POST', `/courses/${course}/weights/preview`, body).then(
      (r) => r.students,
    ),
};

const forumAt = (course: string, item: string) => `/courses/${course}/forum-grades/${item}`;
export const forumGrades = {
  board: (course: string, item: string, signal: AbortSignal) =>
    get<ForumBoard>(forumAt(course, item), signal),
  one: (course: string, item: string, student: string, signal: AbortSignal) =>
    get<ForumWork>(`${forumAt(course, item)}/${student}`, signal),
  grade: (
    course: string,
    item: string,
    student: string,
    body: { grade: string; feedback: string },
  ) => send<ForumBoard>('PUT', `${forumAt(course, item)}/${student}`, body),
  mine: (course: string, item: string, signal: AbortSignal) =>
    get<{ grade: string | null; feedback: string; waiting: boolean }>(
      `/learn${forumAt(course, item)}`,
      signal,
    ),
};

export const scales = {
  get: (signal?: AbortSignal) => get<Scales>('/grade-scales', signal),
  create: (body: object) => send<Scales>('POST', '/grade-scales', body),
  makeDefault: (id: string) => send<Scales>('POST', `/grade-scales/${id}/default`),
  archive: (id: string) => send<Scales>('DELETE', `/grade-scales/${id}`),
  substitute: (body: Pick<Scales, 'substitute_rule' | 'teachers_set_substitute'>) =>
    send<Scales>('PUT', '/institution/substitute', body),
};
