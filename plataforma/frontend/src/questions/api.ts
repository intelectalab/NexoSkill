import { asApiError, request } from '../http';
import { hrefOf } from '../router';
import type { Level as Aspect } from '../theme/palette';
import type { Image } from './images';
import type { Layout, Style } from './presentation';

export type Level = 1 | 2 | 3 | 4 | 5;
export type Status = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

export interface Topic {
  id: string;
  /** Dentro de cuál está. Null: es de las primeras. */
  parent?: string | null;
  /** El nombre de la primera de su rama. */
  unit: string;
  title: string;
  /** «Matemática › Álgebra › Ecuaciones». */
  path?: string;
  depth?: number;
  concept: string;
  questions: number;
  /** Con las de las que tiene dentro. */
  all?: number;
  before: string[];
  can_change: boolean;
  /** Solo en el banco general: cualquiera la practica sin estar en un curso. */
  practice_open?: boolean;
  /** Cuántas suyas están en un cuestionario con nota o en un simulacro. */
  tested?: number;
  /** Cuántas suyas no tienen nivel: esas no salen al practicar. */
  no_level?: number;
}

export interface Bank {
  id: string;
  course_id: string | null;
  topics: Topic[];
  /** Es el general y sus categorías se pueden abrir para practicar. */
  can_open?: boolean;
  /** Los archivos que subió y todavía no guarda. */
  readings?: number;
  /** Lo que esta persona trajo hace poco y todavía puede deshacer. */
  imports?: BankImport[];
  /** El plan deja exportar. */
  can_export?: boolean;
}
export interface BankImport {
  id: string;
  name: string;
  at: string;
  questions: number;
}
export interface SeveralDone {
  done: number;
  /** Las que se quedaron igual. */
  not_mine: number;
  in_use: number;
  /** Las que están en uso, y dónde. */
  stayed?: Stayed[];
}
/** Una que se quedó. Con muchas, llegan las primeras. */
export interface Stayed {
  stem: string;
  where: string[];
}
/** Una pregunta para leerla, con su respuesta. */
export interface LookedQuestion {
  id: string;
  kind: string;
  prompt: Prompt;
  /** Solo en los juegos. */
  board?: Board;
  solution: unknown;
  explanation: string;
  hint: string;
  topic: string;
  level: Level | null;
  status: Status;
  /** Con variables, cuál de sus versiones es. */
  number: number;
  versions: number;
  /** De qué banco es. Null: del general. */
  course_id: string | null;
  can_change: boolean;
}

export interface QuestionRow {
  id: string;
  kind: string;
  stem: string;
  /** Enlace a su primera figura, si tiene. */
  figure: string | null;
  topic: string;
  /** Con las que la contienen. */
  path?: string;
  level: Level | null;
  status: Status;
  has_changes: boolean;
  /** Viene del banco general: aquí es solo una referencia. */
  brought: boolean;
  can_change: boolean;
}

export interface QuestionPage {
  data: QuestionRow[];
  meta: {
    total: number;
    page: number;
    pages: number;
    /** De todas las que cumplen el filtro, las que esta persona puede publicar. */
    drafts?: number;
  };
}

/** Lo que escribe el docente. `content` depende del tipo: lo conoce su archivo en kinds/. */
export interface QuestionInput {
  kind: string;
  stem: string;
  hint: string;
  explanation: string;
  content: unknown;
  /** Un texto que se lee antes; varias preguntas pueden llevar el mismo. */
  case?: string;
  figures?: Figure[];
  /** Se trajo de un archivo sin explicación, y así se puede probar. */
  unexplained?: boolean;
}

export interface Figure {
  image: Image;
  /** De qué archivo salió: así no se trae dos veces. */
  print?: string;
}

export interface Question extends QuestionInput {
  id: string;
  bank_id: string;
  topic_id: string;
  level: Level | null;
  status: Status;
  version: number;
  /** No sale en la práctica de los alumnos. */
  exam_only: boolean;
  has_changes: boolean;
  can_change: boolean;
  used_in: string[];
}

export interface QuestionToSave extends QuestionInput {
  topic_id: string | null;
  level: Level | null;
  exam_only: boolean;
  publish: boolean;
}

export interface TopicInput {
  parent: string | null;
  title: string;
  concept: string;
  before: string[];
}

/** RETRY: puede volver a intentar. Los demás cierran la pregunta y traen la respuesta. */
export type Result =
  | { state: 'RETRY'; fraction: number; feedback: string[]; hint: string; discarded: string[] }
  | {
      state: 'CORRECT' | 'PARTIAL' | 'WRONG' | 'SENT';
      fraction: number | null;
      feedback: string[];
      /** El mensaje de una etapa o un inciso, que se muestra en su sitio. */
      notes?: Record<string, string>;
      solution: unknown;
      explanation: string;
      /** Las imágenes cuya fuente se calló mientras se respondía. */
      owed?: { image: Image }[];
    };

/** Cómo quedó una sola pieza de una lámina. Null: aquí no se dice, y se sabrá al comprobar. */
export type PieceTold = { right: boolean; feedback: string; hint: string } | null;

/** Lo que puso el docente en una respuesta abierta. */
export interface Review {
  points: number;
  max: number;
  comment: string | null;
  criteria: { id: string; text: string; points: number; met: boolean }[];
}

export type Prompt = { stem: string; case?: string; figures?: Figure[] } & Record<string, unknown>;

export interface ActivityQuestion {
  id: string;
  kind: string;
  prompt: Prompt;
  response: unknown;
  result: Result | null;
  /** La calificación del docente, si ya la puso. */
  review?: Review | null;
  /** Solo en los juegos. */
  board?: Board;
}

/** El tablero de un juego: lo guarda el servidor. Cada jugada lleva su turno, para que una repetida no cuente dos veces. */
export type Board = { turn: number } & Record<string, unknown>;
export interface Played {
  board: Board;
  result: Result | null;
}

export interface ActivityState {
  attempt: number;
  finished: boolean;
  /** Null si falta que el docente califique una respuesta abierta. */
  percent: number | null;
  /** Las que ganó en este intento, al terminar. Se muestran en kinder. */
  stars?: number | null;
  /** Con qué porcentaje se completa, si pide una nota. */
  needed?: number | null;
  layout?: Layout;
  style?: Style;
  questions: ActivityQuestion[];
}

export interface Outcome {
  result: Result;
  finished: boolean;
  percent: number | null;
  stars?: number | null;
}

export interface Filter {
  q?: string;
  topic?: string;
  /** «0»: sin las categorías que tiene dentro. */
  subs?: string;
  kind?: string;
  /** «0»: las que no tienen. */
  level?: string;
  status?: string;
  page?: number;
}
const queryOf = (filter: Filter) =>
  new URLSearchParams(
    Object.entries(filter)
      .filter(([, value]) => value !== undefined && value !== '')
      .map(([key, value]) => [key, String(value)]),
  );

/** Lo que conviene mirar de una pregunta traída. No impide guardarla. */
export type Trait = 'LONGEST' | 'NO_CASE' | 'LAST' | 'NEGATIVE' | 'NO_OPENING';

/** Cómo queda una pregunta traída, con su respuesta. */
export interface Shown {
  stem: string;
  case: string;
  explanation: string;
  /** right: null si no es correcta ni incorrecta. `to` es la pareja. */
  lines: { text: string; right: boolean | null; to?: string }[];
}

export interface ReadyQuestion {
  /** Ya guardada. */
  id?: string | null;
  number: number;
  /** En qué línea empieza, si es texto. */
  line: number | null;
  name: string;
  kind: string;
  topic: string;
  /** El que traía el archivo. Null: no traía. */
  level?: number | null;
  notes: string[];
  before: string;
  /** Lo que llegó entero: FORMULA, IMAGE, TABLE, UNIT, VARIABLES. */
  kept: ('FORMULA' | 'IMAGE' | 'TABLE' | 'UNIT' | 'VARIABLES')[];
  images: number;
  traits: Trait[];
  /** La misma en dos archivos lleva la misma huella. */
  print: string;
  shown: Shown;
  preview: { kind: string; prompt: Prompt; board?: Board } | null;
}
export interface UnreadQuestion {
  number: number;
  line: number | null;
  name: string;
  message: string;
  /** Lo que decía, para corregirlo. */
  before: string;
}

/** Lo que venía en un archivo o en un texto pegado. Sin guardar, dice qué pasaría. */
export interface Imported {
  saved: boolean;
  /** Con qué se deshace. */
  import?: string | null;
  published?: boolean;
  ready: ReadyQuestion[];
  errors: UnreadQuestion[];
  repeated: number;
  repeats: { number: number; line: number | null; name: string }[];
  replaced: number;
  new_topics: string[];
  images: number;
  /** Traía nombres o notas de personas, que no se copiaron. */
  people?: boolean;
}

/** Un archivo que el servidor lee en segundo plano. */
export interface Reading {
  id: string;
  name: string;
  state: 'WAITING' | 'READ' | 'FAILED';
  problem: string | null;
}

export type Repeated = 'skip' | 'replace' | 'keep';

export interface ImportOptions {
  save?: boolean;
  level?: string;
  topic?: string;
  repeated?: Repeated;
  image_author?: string;
  image_license?: string;
  case?: string;
  case_for?: number[];
  openings?: number[];
  /** Las categorías nuevas que se cambian, por su camino: otro nombre, o una que ya está. */
  places?: string;
  /** Quedan listas para usarse. */
  publish?: boolean;
}

export type ExportFormat = 'json' | 'xml' | 'xlsx' | 'aiken';
export interface Exported {
  name: string;
  /** Un Excel no es texto: viene en base64. */
  base64?: boolean;
  text: string;
  count: number;
  /** Cuántas no caben en ese formato, por tipo. */
  left_out: Record<string, number>;
  /** Desde cuál sigue el archivo que viene, si no cupieron todas en este. */
  next?: number | null;
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

export const questions = {
  bank: (course: string | null, signal?: AbortSignal) =>
    request<Data<Bank>>(
      'GET',
      course === null ? '/bank' : `/courses/${course}/bank`,
      signal ? { signal } : {},
    ).then(data),
  addTopic: (bank: string, body: TopicInput) =>
    request<Data<Bank> & { topic_id: string }>('POST', `/banks/${bank}/topics`, { body }),
  updateTopic: (id: string, body: TopicInput) =>
    request<Data<Bank>>('PUT', `/topics/${id}`, { body }).then(data),
  openTopic: (id: string, open: boolean) =>
    request<Data<Bank>>('PUT', `/topics/${id}/practice`, { body: { open } }).then(data),
  /** `to`: a dónde pasa lo que tiene. */
  deleteTopic: (id: string, to: string | null) =>
    request<Data<Bank>>('DELETE', `/topics/${id}`, { body: { to } }).then(data),

  list: (bank: string, filter: Filter, signal?: AbortSignal) => {
    const query = queryOf(filter);
    return request<QuestionPage>(
      'GET',
      `/banks/${bank}/questions?${query.toString()}`,
      signal ? { signal } : {},
    );
  },
  get: (id: string, signal?: AbortSignal) =>
    request<Data<Question>>('GET', `/questions/${id}`, signal ? { signal } : {}).then(data),
  look: (id: string, number: number, published: boolean, signal?: AbortSignal) =>
    request<Data<LookedQuestion>>(
      'GET',
      `/questions/${id}/look?number=${String(number)}${published ? '&published=1' : ''}`,
      signal ? { signal } : {},
    ).then(data),
  create: (bank: string, body: QuestionToSave) =>
    request<Data<Question>>('POST', `/banks/${bank}/questions`, { body }).then(data),
  update: (id: string, body: QuestionToSave) =>
    request<Data<Question>>('PUT', `/questions/${id}`, { body }).then(data),
  /** Con las elegidas o, sin `ids`, con todas las del filtro. */
  several: (
    bank: string,
    what: 'publish' | 'move' | 'level' | 'remove',
    {
      ids,
      filter,
      ...more
    }: { ids: string[] | null; filter: Filter; topic_id?: string; to_level?: string },
  ) =>
    request<Data<SeveralDone>>('POST', `/banks/${bank}/questions/several`, {
      body: {
        do: what,
        question_ids: ids,
        ...Object.fromEntries([...queryOf(filter)].filter(([name]) => name !== 'page')),
        ...more,
      },
    }).then(data),
  /** Quita lo que trajo esa importación, salvo lo que ya se usó. */
  undo: (bank: string, id: string) =>
    request<Data<{ gone: number; kept: number; stayed?: Stayed[] }>>(
      'DELETE',
      `/banks/${bank}/imports/${id}`,
    ).then(data),
  /** `from`: el texto, un archivo, o uno que el servidor ya leyó. */
  import: (
    bank: string,
    from: File | string | { reading: string },
    options: ImportOptions,
    signal?: AbortSignal,
  ) => {
    const body = new FormData();
    if (typeof from === 'string') body.set('text', from);
    else if (from instanceof File) body.set('file', from);
    else body.set('reading', from.reading);
    for (const [key, value] of Object.entries(options)) {
      if (Array.isArray(value)) value.forEach((v) => body.append(`${key}[]`, String(v)));
      else if (value !== '' && value !== false) body.set(key, value === true ? '1' : String(value));
    }
    return request<Data<Imported>>('POST', `/banks/${bank}/import`, {
      body,
      ...(signal ? { signal } : {}),
    }).then(data);
  },
  /** Se queda leyendo en el servidor. `batch` junta los que se subieron a la vez. */
  upload: (bank: string, file: File, batch: string, size: number, signal?: AbortSignal) => {
    const body = new FormData();
    body.set('file', file);
    body.set('batch', batch);
    body.set('size', String(size));
    return request<Data<{ id: string }>>('POST', `/banks/${bank}/readings`, {
      body,
      ...(signal ? { signal } : {}),
    }).then(data);
  },
  readings: (bank: string, signal?: AbortSignal) =>
    request<Data<Reading[]>>('GET', `/banks/${bank}/readings`, signal ? { signal } : {}).then(data),
  reading: (bank: string, id: string, signal?: AbortSignal) =>
    request<Data<Imported>>('GET', `/banks/${bank}/readings/${id}`, signal ? { signal } : {}).then(
      data,
    ),
  forgetReadings: (bank: string, ids: string[]) =>
    request<undefined>('DELETE', `/banks/${bank}/readings`, { body: { ids } }),
  /** El archivo tal como se subió. */
  readingFile: async (bank: string, id: string, name: string) => {
    const response = await fetch(hrefOf(`/api/v1/banks/${bank}/readings/${id}/file`)).catch(
      () => null,
    );
    if (!response?.ok) throw asApiError(null);
    return new File([await response.blob()], name);
  },
  export: (bank: string, format: ExportFormat, filter: Filter = {}, from = 0) =>
    request<Data<Exported>>(
      'GET',
      `/banks/${bank}/export?${queryOf({ ...filter, page: 1 }).toString()}&format=${format}${from > 0 ? `&from=${String(from)}` : ''}`,
    ).then(data),
  /** Los aspectos que tiene puesto algún curso. */
  looks: (signal: AbortSignal) =>
    request<Data<Aspect[]>>('GET', '/course-looks', { signal }).then(data),
  /** Lo que dicen las opciones de las elegidas, sin decir cuál es la correcta. */
  options: (course: string, question_ids: string[], signal: AbortSignal) =>
    request<Data<{ kind: string; options: { text: string }[] }[]>>(
      'POST',
      `/courses/${course}/question-options`,
      { body: { question_ids }, signal },
    ).then(data),
  /** Cuáles caben en Excel y cuáles no trae el plan, con el motivo. */
  kinds: (signal: AbortSignal) =>
    request<Data<{ sheet: string[]; locked: Partial<Record<string, string>> }>>(
      'GET',
      '/questions/kinds',
      { signal },
    ).then(data),
  /** Qué campos lleva un tipo y qué se comprueba en ellos. */
  kindRules: (kind: string) =>
    request<Data<{ fields: Record<string, string>; rules: string[] }>>(
      'GET',
      `/questions/kinds/${kind}/rules`,
    ).then(data),
  remove: (id: string) => request<undefined>('DELETE', `/questions/${id}`),
  restore: (id: string) => request<undefined>('POST', `/questions/${id}/restore`),
  makeGeneral: (id: string, topic_id: string) =>
    request<undefined>('POST', `/questions/${id}/general`, { body: { topic_id } }),
  bring: (course: string, question_ids: string[]) =>
    request<undefined>('POST', `/courses/${course}/bank/questions`, { body: { question_ids } }),
  takeOut: (course: string, id: string) =>
    request<undefined>('DELETE', `/courses/${course}/bank/questions/${id}`),

  /** La misma semilla en las dos llamadas: así hablan de las mismas opciones. */
  preview: (
    input: QuestionInput,
    seed: number,
    answer?:
      | { response: unknown; try: number }
      | { moves: { move: object; at: number }[] }
      | { piece: { id: string; to: string } },
  ) =>
    request<
      Data<{
        kind: string;
        prompt: Prompt;
        result: Result | null;
        board?: Board;
        piece?: PieceTold;
      }>
    >('POST', '/questions/preview', {
      body: { ...input, seed, ...answer },
    }).then(data),
  /** Cuántos audios y videos de sus preguntas están en otro sitio. */
  linked: (course: string, signal?: AbortSignal) =>
    request<Data<{ links: number }>>(
      'GET',
      `/courses/${course}/linked-media`,
      signal ? { signal } : {},
    ).then((d) => d.data.links),
  audio: (id: string) =>
    request<Data<{ url: string }>>('GET', `/question-audio/${id}`).then((d) => d.data.url),
};

export const activity = {
  open: (course: string, item: string) =>
    request<Data<{ content: { activity: ActivityState } }>>(
      'GET',
      `/learn/courses/${course}/items/${item}`,
    ).then((d) => d.data.content.activity),
  move: (course: string, item: string, question: string, turn: number, move: object) =>
    request<Data<Played & { finished: boolean; percent: number | null; stars?: number | null }>>(
      'POST',
      `/learn/courses/${course}/items/${item}/questions/${question}/moves`,
      { body: { turn, move } },
    ).then(data),
  piece: (course: string, item: string, question: string, piece: string, to: string) =>
    request<Data<PieceTold>>(
      'POST',
      `/learn/courses/${course}/items/${item}/questions/${question}/pieces`,
      { body: { piece, to } },
    ).then(data),
  record: (course: string, item: string, question: string, audio: Blob) => {
    const body = new FormData();
    body.set('file', audio, 'grabacion');
    return request<Data<{ id: string }>>(
      'POST',
      `/learn/courses/${course}/items/${item}/questions/${question}/recording`,
      { body },
    ).then((d) => d.data.id);
  },
  again: (course: string, item: string) =>
    request<Data<ActivityState>>('POST', `/learn/courses/${course}/items/${item}/again`).then(data),
  answer: (course: string, item: string, question: string, key: string, response: unknown) =>
    request<Data<Outcome>>('POST', `/learn/courses/${course}/items/${item}/questions/${question}`, {
      body: { key, response },
    }).then(data),
};
