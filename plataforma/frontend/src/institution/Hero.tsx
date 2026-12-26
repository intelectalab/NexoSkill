import type { ReactNode } from 'react';

/** La franja del inicio: lo único oscuro de la página, para lo que sigue. */
export function Hero({
  label,
  children,
  aside,
}: {
  label: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <section
      aria-label={label}
      className="bg-hero text-hero-ink grid items-center gap-x-8 gap-y-6 rounded-2xl p-6 sm:p-8 md:grid-cols-[1fr_auto]"
    >
      <div className="grid justify-items-start gap-2">{children}</div>
      {aside}
    </section>
  );
}

export const heroMain =
  'bg-accent text-on-accent rounded-button inline-flex min-h-12 items-center px-6 font-bold no-underline hover:brightness-95 disabled:opacity-50';
export const heroPlain =
  'border-hero-ink/40 rounded-button hover:bg-hero-ink/10 inline-flex min-h-12 items-center border px-6 font-semibold no-underline disabled:opacity-50';
