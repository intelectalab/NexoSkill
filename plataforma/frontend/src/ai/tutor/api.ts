import { ApiError, asApiError, request } from '../../http';

/** Lo que se puede pedir, y sobre qué. */
export type HelpOrder =
  | { task: 'EXPLAIN'; question: string }
  | { task: 'START'; topic: string }
  | { task: 'WEAK'; course: string | null };

export type HelpState =
  | { open: false }
  | {
      open: true;
      /** Está rindiendo un examen: ahora no. */
      exam: boolean;
      left: number;
      limit: number;
    };

interface HelpJob {
  id: string;
  done: boolean;
  problem: string | null;
  text: string | null;
}

const EVERY = 2000;
const pause = (signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, EVERY);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      resolve();
    });
  });

export const tutor = {
  state: (signal?: AbortSignal) =>
    request<{ data: HelpState }>('GET', '/ai/tutor', signal ? { signal } : {}).then((r) => r.data),
  /** La misma `key` dos veces es el mismo pedido: no cuenta otra vez. */
  ask: (key: string, order: HelpOrder) =>
    request<{ data: { id: string } }>('POST', '/ai/tutor', { body: { key, ...order } }).then(
      (r) => r.data.id,
    ),
  /** Espera a que esté escrita. Un corte de internet no la pierde; si ya no corresponde, se dice por qué. */
  read: async (id: string, signal: AbortSignal, failed: string): Promise<string> => {
    for (;;) {
      const job = await request<{ data: HelpJob }>('GET', `/ai/tutor/jobs/${id}`, { signal }).then(
        (r) => r.data,
        (e: unknown) => {
          if (signal.aborted || [401, 403, 404, 409].includes(asApiError(e).status)) throw e;
          return null;
        },
      );
      if (job?.done) {
        if (job.text) return job.text;
        throw new ApiError(422, null, job.problem ?? failed);
      }
      await pause(signal);
    }
  },
};
