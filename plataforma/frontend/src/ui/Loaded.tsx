import type { ReactNode } from 'react';

import { Notice } from './Notice';

/** Mientras se trae algo, si falló y cuando llegó. */
export function Loaded<T>({
  value,
  error,
  children,
}: {
  value: T | null;
  error: string | null;
  children: (value: T) => ReactNode;
}) {
  if (value !== null)
    return (
      <>
        {error && <Notice>{error}</Notice>}
        {children(value)}
      </>
    );
  return error ? (
    <Notice>{error}</Notice>
  ) : (
    <div role="status" className="grid gap-2.5 py-1">
      <span className="sr-only">Abriendo…</span>
      <span aria-hidden="true" className="waiting h-4 w-3/5" />
      <span aria-hidden="true" className="waiting h-4 w-full" />
      <span aria-hidden="true" className="waiting h-4 w-4/5" />
    </div>
  );
}
