import { useSyncExternalStore } from 'react';

/** Un archivo que va camino al servidor, o que ya llegó y se está revisando. */
export interface Transfer {
  id: number;
  name: string;
  /** Cuánto se envió, de 0 a 100. */
  percent: number;
  /** Enviando, ya llegó y el servidor lo guarda, el antivirus lo revisa, o se cortó. */
  phase: 'sending' | 'saving' | 'scanning' | 'failed';
  /** Lo que termina al momento no se muestra: solo parpadearía. */
  shown: boolean;
  /** Por qué no llegó. Sin decirlo: el servidor no pudo recibirlo. */
  reason?: string | undefined;
  cancel?: (() => void) | undefined;
  retry?: (() => void) | undefined;
}

let list: readonly Transfer[] = [];
let last = 0;
const listeners = new Set<() => void>();
const tell = (next: readonly Transfer[]) => {
  list = next;
  listeners.forEach((listener) => listener());
};

const SOON = 400;

/** Empieza a seguir un archivo. Quien lo envía avisa cómo va y cuándo terminó. */
export function follow(name: string, start: Partial<Transfer> = {}) {
  const id = ++last;
  const change = (now: Partial<Transfer>) =>
    tell(list.map((one) => (one.id === id ? { ...one, ...now } : one)));
  tell([...list, { id, name, percent: 0, phase: 'sending', shown: false, ...start }]);
  const timer = setTimeout(() => change({ shown: true }), SOON);
  return {
    change,
    done: () => {
      clearTimeout(timer);
      tell(list.filter((one) => one.id !== id));
    },
  };
}

export const useTransfers = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => list,
  );

/** Cómo se llama lo que se acaba de subir: la revisión solo conoce su identificador. */
const names = new Map<string, string>();
export const named = (id: string, name: string) => void names.set(id, name);
export const nameOf = (id: string) => names.get(id);
export const forget = (id: string) => void names.delete(id);
