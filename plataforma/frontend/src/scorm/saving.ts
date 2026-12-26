import { useCallback, useEffect, useMemo, useState } from 'react';

import { asApiError } from '../http';

type Data = Record<string, string>;
type Save = (data: Data, ended: boolean) => Promise<unknown>;

interface Shown {
  saved: boolean;
  offline: boolean;
  /** Ya no tiene sentido seguir: el intento terminó, cerró o pasa del tamaño. */
  problem: string | null;
}

/** Manda de a uno y en orden. Lo que llega entretanto se junta y sale en el siguiente envío. */
function queue(save: Save, show: (next: Partial<Shown>) => void) {
  let waiting: Data = {};
  let ended = false;
  let full = false;
  let dead = false;
  let running: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;

  const run = async () => {
    while (full && !dead) {
      const [data, last] = [waiting, ended];
      waiting = {};
      full = ended = false;
      try {
        await save(data, last);
        failures = 0;
        if (!full) show({ saved: true, offline: false });
      } catch (e) {
        const { status, message } = asApiError(e);
        if (status !== 0 && status < 500 && status !== 429) {
          dead = true;
          show({ problem: message, offline: false });
          return;
        }
        // Lo que llegó después manda sobre lo que no se pudo enviar
        waiting = { ...data, ...waiting };
        ended ||= last;
        full = true;
        failures++;
        show({ offline: true, saved: false });
        timer = setTimeout(start, Math.min(2000 * failures, 15_000));
        return;
      }
    }
  };
  const start = () => {
    clearTimeout(timer);
    running ??= run().finally(() => (running = null));
    return running;
  };
  return {
    add: (data: Data, last: boolean) => {
      if (dead) return;
      waiting = { ...waiting, ...data };
      ended ||= last;
      full = true;
      void start();
    },
    /** Manda lo que falte. Sin conexión no espera para siempre. */
    flush: async () => {
      await running;
      if (full && !dead) await start();
    },
    stop: () => clearTimeout(timer),
  };
}

export function useSaving(save: Save | null) {
  const [shown, setShown] = useState<Shown>({ saved: false, offline: false, problem: null });
  const line = useMemo(
    () => save && queue(save, (next) => setShown((now) => ({ ...now, ...next }))),
    [save],
  );
  useEffect(() => () => line?.stop(), [line]);
  return {
    ...shown,
    add: useCallback((data: Data, ended: boolean) => line?.add(data, ended), [line]),
    flush: useCallback(() => line?.flush() ?? Promise.resolve(), [line]),
  };
}
