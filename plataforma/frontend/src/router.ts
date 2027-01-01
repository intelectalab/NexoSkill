import { useEffect, useRef, useSyncExternalStore } from 'react';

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

/** La pantalla que tiene algo sin guardar: pregunta antes de que se salga de ella. */
interface Hold {
  dirty: () => boolean;
  ask: (go: () => void) => void;
  /** Dónde estaba: «Atrás» cambia la dirección antes de avisar, y hay que devolverla. */
  href: string;
  state: unknown;
}
let hold: Hold | null = null;

/** Mientras `dirty` diga que sí, nadie sale sin pasar por `ask`. Devuelve cómo dejar de cuidarla. */
export function holdLeaving(dirty: Hold['dirty'], ask: Hold['ask']): () => void {
  const mine: Hold = { dirty, ask, href: location.href, state: null };
  hold = mine;
  return () => {
    if (hold === mine) hold = null;
  };
}

/** Lo que saca de la pantalla sin cambiar la dirección, como cerrar la sesión: también pregunta. */
export function leaving(go: () => void): void {
  if (hold?.dirty()) hold.ask(go);
  else go();
}

// Va antes que quien escucha para dibujar: la pantalla no llega a cambiar
window.addEventListener(
  'popstate',
  (event) => {
    if (!hold?.dirty() || new URL(hold.href).pathname === location.pathname) return;
    event.stopImmediatePropagation();
    history.pushState(hold.state, '', hold.href);
    hold.ask(() => history.back());
  },
  true,
);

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

let before: string | null = null;
/** La pantalla que se veía antes de esta, para contarla al pedir ayuda. */
export const cameFrom = () => before;

/** Con `open`, la pantalla de destino abre además su formulario de crear, o el que se nombre: lo escucha `useOpening`. */
export function navigate(
  path: string,
  { replace = false, open = false }: { replace?: boolean; open?: boolean | string } = {},
): void {
  if (path === currentPath() && !open) return;
  if (path !== currentPath() && hold?.dirty())
    return hold.ask(() => navigate(path, { replace, open }));
  if (path !== currentPath()) before = currentPath();
  const state = open ? { open } : null;
  if (replace || path === currentPath()) history.replaceState(state, '', hrefOf(path));
  else history.pushState(state, '', hrefOf(path));
  listeners.forEach((listener) => listener());
  window.scrollTo(0, 0);
}

/** Abre el formulario de esta pantalla cuando se llegó desde «Crear». Una sola vez: volver atrás no lo repite. */
export function useOpening(ready: boolean, open: (what: boolean | string) => void): void {
  const latest = useRef(open);
  const path = usePath();
  useEffect(() => {
    latest.current = open;
  });
  useEffect(() => {
    if (!ready) return;
    const check = () => {
      // La pantalla que se está dejando también escucha: el aviso es para la que llega
      if (path !== currentPath()) return;
      const what = (history.state as { open?: boolean | string } | null)?.open;
      if (!what) return;
      history.replaceState(null, '');
      latest.current(what);
    };
    check();
    return subscribe(check);
  }, [ready, path]);
}
