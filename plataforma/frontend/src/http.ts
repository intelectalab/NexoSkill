import { hrefOf } from './router';
import { follow, named } from './transfers';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
    message: string,
    /** Primer mensaje de cada campo con error. */
    readonly fields: Record<string, string> = {},
    /** La respuesta completa, para quien necesite algo más que el mensaje. */
    readonly body: unknown = null,
  ) {
    super(message);
  }
}

const NO_SERVER = 'No se pudo completar. Revisa tu conexión y vuelve a intentar.';
const TOO_HEAVY = 'El archivo pesa más de lo que se puede subir. Elige uno más liviano.';
/** El servidor está ocupado o falló: el mismo archivo puede entrar en un momento. */
const PASSING = [408, 429, 500, 502, 503, 504];

function csrfToken(): string {
  const found = /(?:^|; )XSRF-TOKEN=([^;]*)/.exec(document.cookie);
  return decodeURIComponent(found?.[1] ?? '');
}

/** `file`: se envió un archivo. Quien lo eligió necesita saber qué tiene, aunque el botón no sea de un formulario. */
function toError(status: number, body: unknown, file = false): ApiError {
  const data = (typeof body === 'object' && body !== null ? body : {}) as {
    code?: unknown;
    message?: unknown;
    errors?: Record<string, string[]>;
  };
  const fields = Object.fromEntries(
    Object.entries(data.errors ?? {}).map(([name, messages]) => [name, messages[0] ?? '']),
  );
  const code = typeof data.code === 'string' ? data.code : null;
  // Solo se muestran los textos escritos para la persona: los de un campo o los que llevan código.
  const reason = file ? (Object.values(fields)[0] ?? (status === 413 ? TOO_HEAVY : null)) : null;
  const message =
    code !== null && typeof data.message === 'string' ? data.message : (reason ?? NO_SERVER);
  return new ApiError(status, code, message, fields, body);
}

function toBody(body: unknown): BodyInit | null {
  if (body === undefined) return null;
  return body instanceof FormData ? body : JSON.stringify(body);
}

/** Los archivos vienen como «/api/v1/…»: les falta lo que va delante de esta institución. */
const ownLinks = (key: string, value: unknown): unknown =>
  ['url', 'view', 'logo', 'photo'].includes(key) &&
  typeof value === 'string' &&
  value.startsWith('/api/v1/')
    ? hrefOf(value)
    : value;

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
interface Options {
  body?: unknown;
  signal?: AbortSignal;
  /** Quien lo envía ya muestra cómo va. */
  quiet?: boolean;
}

const CSRF_EXPIRED = 419;
export const CANCELLED = 'CANCELLED';

const fileIn = (body: unknown): File | null =>
  body instanceof FormData
    ? ([...body.values()].find((value): value is File => value instanceof File) ?? null)
    : null;

const BROKEN = 'Se cortó la conexión.';
/** Por qué no entró, si el servidor lo escribió para la persona. */
const reasonIn = (response: string): string | undefined => {
  try {
    const { code, message } = JSON.parse(response) as { code?: unknown; message?: unknown };
    return typeof code === 'string' && typeof message === 'string' ? message : undefined;
  } catch {
    return undefined;
  }
};

/**
 * Un archivo va por aquí: `fetch` no dice cuánto se envió. Si se corta la conexión o el servidor falla, espera a que se
 * pida otra vez, sin volver a elegirlo.
 */
function upload(
  method: Method,
  url: string,
  headers: Record<string, string>,
  { body, signal }: Options,
  file: File,
): Promise<Response> {
  return new Promise((resolve, reject) => {
    let xhr: XMLHttpRequest | null = null;
    const transfer = follow(file.name);
    const finish = () => {
      signal?.removeEventListener('abort', cancel);
      transfer.done();
    };
    const cancel = () => {
      xhr?.abort();
      finish();
      reject(
        signal?.aborted
          ? new DOMException('Aborted', 'AbortError')
          : new ApiError(0, CANCELLED, 'Cancelaste la subida.'),
      );
    };
    const start = () => {
      xhr = new XMLHttpRequest();
      xhr.open(method, url);
      for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
      xhr.upload.onprogress = (e) => {
        if (!e.lengthComputable) return;
        const percent = Math.floor((100 * e.loaded) / e.total);
        transfer.change({ percent, phase: percent === 100 ? 'saving' : 'sending' });
      };
      const failed = (reason?: string) =>
        transfer.change({
          phase: 'failed',
          shown: true,
          reason,
          retry: () => {
            transfer.change({ phase: 'sending', percent: 0, retry: undefined });
            start();
          },
        });
      xhr.onload = () => {
        const { status, responseText } = xhr ?? { status: 0, responseText: '' };
        if (PASSING.includes(status)) return failed(reasonIn(responseText));
        finish();
        // Una respuesta sin contenido no admite ni siquiera un texto vacío
        resolve(new Response([204, 205, 304].includes(status) ? null : responseText, { status }));
      };
      xhr.onerror = () => failed(BROKEN);
      transfer.change({ cancel });
      xhr.send(body as FormData);
    };
    signal?.addEventListener('abort', cancel);
    if (signal?.aborted) cancel();
    else start();
  });
}

async function send(method: Method, path: string, options: Options): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (method !== 'GET') {
    // Con un archivo, el navegador pone el tipo y su separador.
    if (!(options.body instanceof FormData)) headers['Content-Type'] = 'application/json';
    headers['X-XSRF-TOKEN'] = csrfToken();
  }

  const file = options.quiet ? null : fileIn(options.body);
  if (file) return upload(method, hrefOf(`/api/v1${path}`), headers, options, file);

  try {
    return await fetch(hrefOf(`/api/v1${path}`), {
      method,
      headers,
      signal: options.signal ?? null,
      body: toBody(options.body),
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError(0, null, NO_SERVER);
  }
}

/** Quien quiera saber que algo se envió bien: así una pantalla se entera de lo que hace otra dentro de ella. */
const sentListeners = new Set<() => void>();
export function onSent(listener: () => void): () => void {
  sentListeners.add(listener);
  return () => void sentListeners.delete(listener);
}

export async function request<T>(method: Method, path: string, options: Options = {}): Promise<T> {
  let response = await send(method, path, options);

  // La marca contra envíos falsos todavía no existe o venció: consultar la sesión la renueva.
  if (response.status === CSRF_EXPIRED) {
    await send('GET', path.startsWith('/platform/') ? '/platform/session' : '/session', {});
    response = await send(method, path, options);
  }

  if (response.ok && method !== 'GET') sentListeners.forEach((listener) => listener());
  if (response.status === 204 || response.status === 202) return undefined as T;
  const body: unknown = await response
    .text()
    .then((text) => JSON.parse(text, ownLinks) as unknown)
    .catch(() => null);
  const file = fileIn(options.body);
  if (!response.ok) throw toError(response.status, body, file !== null);
  const stored = (body as { data?: { id?: unknown } } | null)?.data?.id;
  if (file && typeof stored === 'string') named(stored, file.name);
  return body as T;
}

export const asApiError = (error: unknown): ApiError =>
  error instanceof ApiError ? error : new ApiError(0, null, NO_SERVER);
