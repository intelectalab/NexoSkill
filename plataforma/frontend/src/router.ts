import { useSyncExternalStore } from 'react';

/** Lo que va delante cuando la institución se abre por ruta: «/colegio». Con subdominio, nada. */
let base = '';
export const setBase = (next: string) => {
  base = next;
};
export const isByPath = () => base !== '';

/** La dirección completa de una pantalla o de la API, para un enlace. */
export const hrefOf = (path: string) => `${base}${path}`;

/** La pantalla que se está viendo, sin lo que va delante. */
export const currentPath = () => location.pathname.slice(base.length) || '/';

/** Navegación sin recargar la página: la dirección cambia y «Atrás» funciona. */
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('popstate', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('popstate', listener);
  };
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, currentPath);
}

export function navigate(path: string, { replace = false } = {}): void {
  if (path === currentPath()) return;
  if (replace) history.replaceState(null, '', hrefOf(path));
  else history.pushState(null, '', hrefOf(path));
  listeners.forEach((listener) => listener());
  window.scrollTo(0, 0);
}
