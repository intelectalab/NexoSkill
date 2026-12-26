import type { ReactNode } from 'react';

import { plain } from './plain';
import { RichText } from './RichText';

/** El lapicero rojo del docente. Aparece solo cuando algo se corrige: nunca de adorno. */
export function Tick({
  wrong = false,
  className = 'size-9',
}: {
  wrong?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 40 40"
      aria-hidden="true"
      className={`shrink-0 overflow-visible ${className}`}
    >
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
        className="pointer-events-none absolute -inset-x-[0.6em] -inset-y-[0.35em] h-[calc(100%+0.7em)] w-[calc(100%+1.2em)] overflow-visible"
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

/** La nota, como la escribe el docente arriba de la hoja. */
export function PenScore({ children }: { children: ReactNode }) {
  return (
    <p className="font-pen text-pen text-4xl leading-relaxed break-words sm:text-5xl sm:leading-relaxed">
      {children}
    </p>
  );
}

/** Lo que escribió el docente. Si es largo o lleva formato, va con la letra de siempre, que se lee mejor. */
const SHORT = 160;
export function TeacherNote({ text }: { text: string }) {
  return text.length <= SHORT && plain(text) === text.trim() ? (
    <p className="font-pen text-pen text-lg leading-loose break-words whitespace-pre-wrap">
      {text}
    </p>
  ) : (
    <RichText text={text} />
  );
}
