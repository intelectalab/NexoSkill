import type { ReactNode } from 'react';

/** Un problema que la persona debe leer. Los lectores de pantalla lo anuncian. */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="bg-bad-soft text-bad rounded-xl px-4 py-3 font-semibold">
      {children}
    </p>
  );
}
