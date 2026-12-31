import { useEffect, useRef, useState } from 'react';

import { asApiError } from '../http';

const PAUSE = 800;

/**
 * Guarda solo, al dejar de escribir. Lo que se cambia mientras tanto sale en el siguiente envío, nunca dos a la vez.
 * Si un dato está mal, los demás se guardan igual, salvo que vayan juntos (`together`).
 */
export function useAutosave<T extends object>(
  save: (change: Partial<T>) => Promise<void>,
  { together = false }: { together?: boolean } = {},
) {
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const pending = useRef<Partial<T>>({});
  const running = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef(save);
  useEffect(() => {
    latest.current = save;
  });

  const work = async () => {
    while (Object.keys(pending.current).length > 0) {
      const batch = pending.current;
      pending.current = {};
      setState('saving');
      try {
        await latest.current(batch);
        setMessage(null);
        setState('saved');
      } catch (e) {
        const error = asApiError(e);
        const wrong = Object.keys(error.fields).map((name) => name.split('.')[0]);
        const rest = Object.fromEntries(
          Object.entries(batch).filter(([name]) => !wrong.includes(name)),
        ) as Partial<T>;
        if (wrong.length > 0) {
          setFields((now) => ({ ...now, ...error.fields }));
          setState('idle');
          if (!together && Object.keys(rest).length < Object.keys(batch).length)
            pending.current = { ...rest, ...pending.current };
          continue;
        }
        pending.current = { ...batch, ...pending.current };
        setMessage(error.message);
        setState('failed');
        return;
      }
    }
  };
  /** Guarda ya lo que falta, y espera a que termine. */
  const flush = (): Promise<void> => {
    clearTimeout(timer.current);
    running.current ??= work().finally(() => {
      running.current = null;
    });
    return running.current;
  };
  const change = (next: Partial<T>) => {
    pending.current = { ...pending.current, ...next };
    setFields((now) =>
      Object.fromEntries(
        Object.entries(now).filter(([name]) => !((name.split('.')[0] ?? '') in next)),
      ),
    );
    setState('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), PAUSE);
  };

  // Al salir de la pantalla no se pierde lo último que se escribió
  const last = useRef(flush);
  useEffect(() => {
    last.current = flush;
  });
  useEffect(() => {
    const leave = () => void last.current();
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, []);

  return { change, flush, state, message, fields };
}

export type Autosave = Pick<
  ReturnType<typeof useAutosave>,
  'flush' | 'state' | 'message' | 'fields'
>;

/** De varios que guardan en la misma pantalla, el que hay que mirar: «Todo guardado» es de todos o de ninguno. */
export function mostUrgent(...autos: [Autosave, ...Autosave[]]): Autosave {
  const wrong = (a: Autosave) => Object.keys(a.fields).length > 0;
  return (
    autos.find((a) => a.state === 'failed') ??
    autos.find((a) => a.state === 'saving') ??
    autos.find(wrong) ??
    autos.find((a) => a.state === 'saved') ??
    autos[0]
  );
}
