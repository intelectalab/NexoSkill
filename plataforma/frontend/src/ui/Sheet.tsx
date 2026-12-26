import type { ComponentPropsWithRef } from 'react';

/** La hoja donde se responde: práctica, actividad, reto y vista previa. */
export const Sheet = ({ className = '', ...props }: ComponentPropsWithRef<'section'>) => (
  <section
    className={`border-line bg-surface min-w-0 rounded-2xl border p-5 sm:p-8 ${className}`}
    {...props}
  />
);
