import { useEffect, useRef, useState } from 'react';

interface Kept<T> {
  /** Lo que estaba guardado en el curso cuando se empezó: si cambió, lo de aquí ya no sirve. */
  base: string;
  at: string;
  values: T;
}

/** Lo que se deja a medias se quita solo después de un mes. */
const DAYS = 30;
const PREFIX = 'nexo:borrador:';

function readKept<T>(key: string, base: string): Kept<T> | null {
  try {
    const kept = JSON.parse(localStorage.getItem(key) ?? 'null') as Kept<T> | null;
    const old = kept !== null && Date.now() - Date.parse(kept.at) > DAYS * 86_400_000;
    return kept === null || kept.base !== base || old ? null : kept;
  } catch {
    return null;
  }
}

/**
 * Guarda en este navegador lo que se va escribiendo, para seguir donde quedó. No llega al servidor
 * hasta que la persona guarda.
 */
export function useKept<T>(name: string, base: string, start: () => T) {
  const key = PREFIX + name;
  const [found] = useState(() => readKept<T>(key, base));
  const [values, setValues] = useState<T>(() => found?.values ?? start());
  const [savedAt, setSavedAt] = useState<string | null>(found?.at ?? null);
  const [resumed, setResumed] = useState(found !== null);
  const touched = useRef(false);

  useEffect(() => {
    if (!touched.current) return;
    const timer = setTimeout(() => {
      const at = new Date().toISOString();
      try {
        localStorage.setItem(key, JSON.stringify({ base, at, values }));
        setSavedAt(at);
      } catch {
        // Sin espacio en el navegador: se sigue escribiendo igual, solo que no queda copia
        setSavedAt(null);
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [key, base, values]);

  const forget = () => {
    touched.current = false;
    localStorage.removeItem(key);
    setSavedAt(null);
    setResumed(false);
  };
  return {
    values,
    change: (next: (now: T) => T) => {
      touched.current = true;
      setValues(next);
    },
    savedAt,
    /** Al abrir se encontró algo a medias. */
    resumed,
    forget,
    restart: () => {
      forget();
      setValues(start());
    },
  };
}
