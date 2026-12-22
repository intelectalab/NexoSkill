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
  return error ? <Notice>{error}</Notice> : <p role="status">Abriendo…</p>;
}
