import { createContext, type ReactNode, useContext } from 'react';

/** A pantalla completa, los botones van siempre a la vista, abajo. */
export const DockContext = createContext(false);

export function Dock({ children }: { children: ReactNode }) {
  return useContext(DockContext) ? (
    <div className="border-line bg-surface fixed inset-x-0 bottom-0 z-10 border-t pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
        {children}
      </div>
    </div>
  ) : (
    children
  );
}
