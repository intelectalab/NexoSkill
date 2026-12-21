export interface Service {
  code: string;
  ok: boolean;
}

export interface Status {
  ok: boolean;
  services: Service[];
}

function isStatus(value: unknown): value is Status {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.ok === 'boolean' &&
    Array.isArray(v.services) &&
    v.services.every(
      (s: unknown) =>
        typeof s === 'object' &&
        s !== null &&
        'code' in s &&
        typeof s.code === 'string' &&
        'ok' in s &&
        typeof s.ok === 'boolean',
    )
  );
}

/** Un 503 también trae el detalle: significa que algún servicio está caído. */
export async function fetchStatus(signal: AbortSignal): Promise<Status> {
  const response = await fetch('/api/v1/status', {
    signal,
    headers: { Accept: 'application/json' },
  });
  const body = (await response.json()) as { data?: unknown };
  if (!isStatus(body.data)) throw new Error('Respuesta inesperada');
  return body.data;
}
