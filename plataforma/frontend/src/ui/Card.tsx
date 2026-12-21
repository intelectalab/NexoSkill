import type { ReactNode } from 'react';

/** Página centrada de una sola tarea: ingresar, elegir contraseña, avisos. */
export function Card({
  color,
  eyebrow,
  title,
  children,
}: {
  color?: string | undefined;
  eyebrow?: string | undefined;
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <div
        className="border-line bg-surface grid w-full max-w-md gap-5 rounded-2xl border border-t-8 p-6 sm:p-8"
        style={color ? { borderTopColor: color } : undefined}
      >
        <header className="grid gap-1">
          {eyebrow && <p className="font-semibold break-words">{eyebrow}</p>}
          <h1 className="text-3xl font-bold text-balance break-words">{title}</h1>
        </header>
        {children}
      </div>
    </main>
  );
}
