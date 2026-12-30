import { ApiError, asApiError, CANCELLED, request } from '../http';
import { follow } from '../transfers';

export interface Package {
  id: string;
  name: string;
  status: 'CHECKING' | 'READY' | 'REJECTED';
  /** Por qué no se admitió. */
  problem: string | null;
  version: '1.2' | '2004' | null;
  title: string | null;
  lessons: number | null;
  /** El puntaje con que se aprueba, si el paquete lo dice. */
  mastery: number | null;
}

export type Policy = 'BEST' | 'LAST' | 'NONE';

export interface ScormSettings {
  package_id: string | null;
  package?: Package | null;
  text: string;
  /** Vacío: sin límite. */
  attempts: number | '' | null;
  policy: Policy;
  weight: number | '';
}

export type PlayStatus = 'STARTED' | 'INCOMPLETE' | 'COMPLETED' | 'PASSED' | 'FAILED';

export interface ScormCover {
  text: string;
  attempts_max: number | null;
  attempts_left: number | null;
  policy: Policy;
  closed: boolean;
  state: 'NEW' | 'STARTED' | 'OVER';
  attempts: {
    number: number;
    status: PlayStatus;
    percent: number | null;
    seconds: number;
    at: string;
  }[];
  percent: number | null;
}

/** Lo que hace falta para abrirlo. Sin intento, solo se mira. */
export interface Launch {
  attempt: string | null;
  src: string;
  entry: string;
  data: Record<string, string>;
}

export interface PersonResult {
  id: string;
  name: string;
  attempts: number;
  status: PlayStatus | null;
  percent: number | null;
  seconds: number;
  at: string | null;
}

interface Data<T> {
  data: T;
}
const PART = 8 * 1024 * 1024;
const room = (course: string, item: string) => `/learn/courses/${course}/items/${item}/scorm`;

/** Lo sube por partes: si se corta la conexión, sigue donde iba. */
async function upload(
  course: string,
  file: File,
  onProgress: (percent: number) => void,
): Promise<Package> {
  const id = crypto.randomUUID();
  const stop = new AbortController();
  const transfer = follow(file.name, { cancel: () => stop.abort() });
  try {
    await sendParts(course, id, file, stop.signal, (percent) => {
      transfer.change({ percent, phase: percent === 100 ? 'saving' : 'sending' });
      onProgress(percent);
    });
  } catch (e) {
    throw stop.signal.aborted ? new ApiError(0, CANCELLED, 'Cancelaste la subida.') : e;
  } finally {
    transfer.done();
  }
  const { data } = await request<Data<{ id: string }>>('POST', `/courses/${course}/scorm`, {
    body: { upload: id, name: file.name, size: file.size },
  });
  return scorm.package(course, data.id);
}

async function sendParts(
  course: string,
  id: string,
  file: File,
  signal: AbortSignal,
  onProgress: (percent: number) => void,
): Promise<void> {
  let sent = 0;
  let failures = 0;
  while (sent < file.size) {
    const body = new FormData();
    body.set('upload', id);
    body.set('offset', String(sent));
    body.set('size', String(file.size));
    body.set('file', file.slice(sent, sent + PART), 'parte');
    try {
      const { data } = await request<Data<{ received: number }>>(
        'POST',
        `/courses/${course}/scorm/parts`,
        { body, signal, quiet: true },
      );
      sent = data.received;
      failures = 0;
      onProgress(Math.floor((100 * sent) / file.size));
    } catch (e) {
      const { status } = asApiError(e);
      if (signal.aborted) throw e;
      if ((status !== 0 && status < 500) || ++failures > 4) throw e;
      await new Promise((resolve) => setTimeout(resolve, failures * 2000));
    }
  }
}

export const scorm = {
  upload,
  package: (course: string, id: string, signal?: AbortSignal) =>
    request<Data<Package>>('GET', `/courses/${course}/scorm/${id}`, signal ? { signal } : {}).then(
      ({ data }) => data,
    ),
  /** Para quien arma el curso: nada se guarda. */
  look: (course: string, id: string) =>
    request<Data<Launch>>('POST', `/courses/${course}/scorm/${id}/open`).then(({ data }) => data),
  results: (course: string, item: string, signal: AbortSignal) =>
    request<Data<PersonResult[]>>('GET', `/courses/${course}/items/${item}/scorm/results`, {
      signal,
    }).then(({ data }) => data),
  cover: (course: string, item: string, signal?: AbortSignal) =>
    request<Data<ScormCover>>('GET', room(course, item), signal ? { signal } : {}).then(
      ({ data }) => data,
    ),
  open: (course: string, item: string, again: boolean) =>
    request<Data<Launch>>('POST', `${room(course, item)}/open`, { body: { again } }).then(
      ({ data }) => data,
    ),
  commit: (
    course: string,
    item: string,
    attempt: string,
    data: Record<string, string>,
    ended: boolean,
  ) => request('PUT', `${room(course, item)}/${attempt}`, { body: { data, ended } }),
};

/** Espera a que se descomprima y se revise. */
export async function checked(
  course: string,
  first: Package,
  signal?: AbortSignal,
): Promise<Package> {
  let shown = first;
  for (let turn = 0; shown.status === 'CHECKING' && turn < 200; turn++) {
    await new Promise((resolve) => setTimeout(resolve, Math.min(1000 + turn * 500, 5000)));
    if (signal?.aborted) return shown;
    // Un corte de la conexión no lo da por perdido: se vuelve a preguntar
    shown = await scorm.package(course, first.id, signal).catch(() => shown);
  }
  return shown;
}

export const emptyScorm: ScormSettings = {
  package_id: null,
  package: null,
  text: '',
  attempts: 1,
  policy: 'BEST',
  weight: 10,
};
export const isPackage = (file: { name: string }) => /\.zip$/i.test(file.name);
