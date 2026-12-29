import { type ReactNode, useEffect, useRef } from 'react';

import { texts } from './texts';

export type Step = keyof typeof texts.names;

/** Los pasos a la izquierda, el que se está llenando al medio y cómo va quedando a la derecha. */
export function Frame({
  steps,
  step,
  onStep,
  status,
  preview,
  children,
}: {
  steps: Step[];
  step: Step;
  /** Null: todavía no hay curso y solo se puede escribir su nombre. */
  onStep: ((step: Step) => void) | null;
  status?: ReactNode;
  preview: ReactNode;
  children: ReactNode;
}) {
  const list = useRef<HTMLOListElement>(null);
  // En el celular los pasos van en una fila: el actual siempre a la vista, sin mover la página
  useEffect(() => {
    const row = list.current;
    const now = row?.querySelector<HTMLElement>('[aria-current]')?.parentElement;
    if (row && now) row.scrollLeft = now.offsetLeft - row.offsetLeft - 8;
  }, [step]);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[13rem_minmax(0,1fr)] xl:grid-cols-[13rem_minmax(0,1fr)_16rem]">
      <nav aria-label={texts.steps} className="min-w-0">
        <ol
          ref={list}
          className="-mx-1 flex gap-1 overflow-x-auto p-1 [scrollbar-width:thin] lg:grid"
        >
          {steps.map((key, i) => (
            <li key={key} className="shrink-0 lg:shrink">
              <button
                type="button"
                disabled={onStep === null && key !== step}
                aria-current={key === step ? 'step' : undefined}
                onClick={() => onStep?.(key)}
                className="group hover:bg-soft aria-[current]:bg-brand-tint flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-left font-semibold whitespace-nowrap disabled:opacity-60 lg:whitespace-normal"
              >
                <span
                  aria-hidden="true"
                  className="border-muted group-aria-[current]:bg-brand group-aria-[current]:border-brand group-aria-[current]:text-on-brand grid size-7 shrink-0 place-items-center rounded-full border text-sm tabular-nums"
                >
                  {i + 1}
                </span>
                {texts.names[key]}
              </button>
            </li>
          ))}
        </ol>
        {status && <div className="text-muted min-h-6 px-2.5 pt-2 text-[0.9375rem]">{status}</div>}
      </nav>
      <section className="border-line bg-surface grid min-w-0 gap-5 rounded-2xl border p-5">
        {children}
      </section>
      <aside
        aria-label={texts.preview}
        className="grid max-w-xs gap-3 lg:col-start-2 xl:col-start-3 xl:max-w-none"
      >
        <h2 className="text-lg font-bold">{texts.preview}</h2>
        {preview}
      </aside>
    </div>
  );
}
