import type { Popup } from './api';

const key = (id: string) => `nexo.aviso.${id}`;
const DAY = 86_400_000;

/** Los que cerró desde que abrió la página: al ir de una pantalla a otra no vuelven. */
const closed = new Set<string>();

const store = (popup: Popup): Storage | null => {
  try {
    return popup.frequency === 'ALWAYS'
      ? null
      : popup.frequency === 'SESSION'
        ? sessionStorage
        : localStorage;
  } catch {
    // Un navegador que no deja guardar: sale en cada visita
    return null;
  }
};

const read = (popup: Popup) => {
  try {
    return store(popup)?.getItem(key(popup.id)) ?? null;
  } catch {
    return null;
  }
};

/** ¿Le toca verlo? Solo lo sabe este navegador: no se guarda en ninguna otra parte. */
export function isDue(popup: Popup, now = Date.now()): boolean {
  if (closed.has(popup.id)) return false;
  const last = read(popup);
  if (last === null) return true;
  return popup.frequency === 'DAYS' && now - Number(last) >= (popup.every_days ?? 1) * DAY;
}

export function remember(popup: Popup, now = Date.now()): void {
  try {
    store(popup)?.setItem(key(popup.id), String(now));
  } catch {
    // Sin sitio donde guardarlo
  }
}

export const close = (popup: Popup) => void closed.add(popup.id);
/** Como si se abriera la página otra vez. */
export const reopen = () => closed.clear();
