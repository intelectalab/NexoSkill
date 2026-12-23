import type { ReactNode } from 'react';

/** El lapicero rojo del docente. Aparece solo cuando algo se corrige: nunca de adorno. */
export function Tick({ wrong = false }: { wrong?: boolean }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className="size-9 overflow-visible">
      <path
        pathLength={1}
        className="pen-stroke"
        d={wrong ? 'M8 8l24 24m0-24L8 32' : 'M6 22l11 13L36 4'}
      />
    </svg>
  );
}

/** Encierra algo en un círculo hecho a mano. */
export function Ring({ children }: { children: ReactNode }) {
  return (
    <span className="relative inline-block">
      {children}
      <svg
        viewBox="0 0 100 60"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-2.5 -inset-y-1.5 h-[calc(100%+0.75rem)] w-[calc(100%+1.25rem)] overflow-visible"
      >
        <path
          vectorEffect="non-scaling-stroke"
          className="pen-stroke [stroke-dasharray:none]"
          d="M78 9C48-1 7 7 6 29s46 31 74 20S99 15 60 6"
        />
      </svg>
    </span>
  );
}

export function PenNote({ children }: { children: ReactNode }) {
  return <p className="font-pen text-pen text-lg leading-loose">{children}</p>;
}
