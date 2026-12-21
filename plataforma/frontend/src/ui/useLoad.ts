import { useEffect, useState } from 'react';

import { asApiError } from '../http';

/** Trae algo al abrir una pantalla, y otra vez cuando cambia la clave. */
export function useLoad<T>(
  load: (signal: AbortSignal) => Promise<T>,
  key: string,
): [T | null, string | null, (value: T) => void] {
  const [value, setValue] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      (next) => {
        if (controller.signal.aborted) return;
        setValue(next);
        setError(null);
      },
      (e: unknown) => {
        if (!controller.signal.aborted) setError(asApiError(e).message);
      },
    );
    return () => controller.abort();
    // `load` cambia en cada render; lo que importa es la clave
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return [value, error, setValue];
}
