import { useSyncExternalStore } from 'react';

/** Claro, oscuro o el del equipo. Se recuerda en cada equipo, no en la cuenta. */
export type SchemeChoice = 'auto' | 'light' | 'dark';

const KEY = 'nexoskill.tema';
const listeners = new Set<() => void>();

function read(): SchemeChoice {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'auto';
  } catch {
    return 'auto';
  }
}

export function applyScheme(choice: SchemeChoice = read()): void {
  document.documentElement.style.colorScheme = choice === 'auto' ? 'light dark' : choice;
}

export function setScheme(choice: SchemeChoice): void {
  try {
    if (choice === 'auto') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    // Sin almacenamiento (navegación privada): vale solo mientras la página siga abierta.
  }
  applyScheme(choice);
  listeners.forEach((listener) => listener());
}

export function useScheme(): SchemeChoice {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => (document.documentElement.style.colorScheme === 'light dark' ? 'auto' : read()),
  );
}
