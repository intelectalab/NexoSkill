export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
    message: string,
    /** Primer mensaje de cada campo con error. */
    readonly fields: Record<string, string> = {},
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
  return new ApiError(status, code, message, fields);
}

export async function request<T>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  options: { body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (method !== 'GET') {
    headers['Content-Type'] = 'application/json';
    headers['X-XSRF-TOKEN'] = csrfToken();
  }

  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      headers,
      signal: options.signal ?? null,
      body: options.body === undefined ? null : JSON.stringify(options.body),
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError(0, null, NO_SERVER);
  }

  if (response.status === 204) return undefined as T;
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw toError(response.status, body);
  return body as T;
}

export const asApiError = (error: unknown): ApiError =>
  error instanceof ApiError ? error : new ApiError(0, null, NO_SERVER);
