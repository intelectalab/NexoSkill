import { ApiError, asApiError } from '../http';
import { ai, type Job } from './api';

const EVERY = 2500;

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      resolve();
    });
  });

/** Espera a que un pedido esté listo y toma su resultado. Un corte de internet no lo pierde. */
export async function waitFor<T>(
  id: string,
  take: (job: Job) => T | null | undefined,
  failed: string,
  signal: AbortSignal,
): Promise<T> {
  for (;;) {
    const job = await ai.job(id, signal).catch((e: unknown) => {
      if (signal.aborted || asApiError(e).status === 404) throw e;
      return null;
    });
    if (job?.done) {
      const result = take(job);
      if (result) return result;
      throw new ApiError(422, null, job.problem ?? failed);
    }
    await pause(EVERY, signal);
  }
}
