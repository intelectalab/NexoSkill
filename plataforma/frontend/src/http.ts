import { hrefOf } from './router';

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

function csrfToken(): string {
  const found = /(?:^|; )XSRF-TOKEN=([^;]*)/.exec(document.cookie);
  return decodeURIComponent(found?.[1] ?? '');
}

function toError(status: number, body: unknown): ApiError {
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
  const message = code !== null && typeof data.message === 'string' ? data.message : NO_SERVER;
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
}

const CSRF_EXPIRED = 419;

async function send(method: Method, path: string, options: Options): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (method !== 'GET') {
    // Con un archivo, el navegador pone el tipo y su separador.
    if (!(options.body instanceof FormData)) headers['Content-Type'] = 'application/json';
    headers['X-XSRF-TOKEN'] = csrfToken();
  }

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
  if (!response.ok) throw toError(response.status, body);
  return body as T;
}

export const asApiError = (error: unknown): ApiError =>
  error instanceof ApiError ? error : new ApiError(0, null, NO_SERVER);
