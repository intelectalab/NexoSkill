import { Check, ChevronDown, Lock } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';

import { Link } from '../ui/Link';
import type { ItemType } from './api';
import { icons } from './icons';
import { texts } from './texts';

/** El índice, el contenido y el lugar que ocupa cada uno. */
export const columns = 'grid gap-x-7.5 gap-y-6 min-[1060px]:grid-cols-[230px_minmax(0,1fr)]';

export interface IndexSection {
  id: string;
  title: string;
  items: { id: string; title: string; done?: boolean }[];
}

/** Lo lleva a su lugar en la página, aunque su sección esté cerrada. */
function reach(id: string) {
  const place = document.getElementById(`elemento-${id}`);
  const box = place?.closest('details');
  if (box) box.open = true;
  place?.scrollIntoView({ block: 'center' });
}

export function CourseIndex({ sections }: { sections: IndexSection[] }) {
  return (
    <aside
      aria-label={texts.index}
      className="top-21 grid max-h-[calc(100dvh-6rem)] content-start gap-3 self-start overflow-y-auto max-[1059px]:hidden min-[1060px]:sticky"
    >
      <h2 className="font-sans text-base font-bold">{texts.index}</h2>
      {sections.map((section) => (
        <details key={section.id} open>
          <summary className="min-h-9 cursor-pointer py-1 font-semibold break-words">
            {section.title}
          </summary>
          <ul>
            {section.items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => reach(item.id)}
                  className="hover:bg-soft flex min-h-9 w-full items-baseline gap-2.5 rounded-md px-1.5 py-1.5 text-left text-[0.9375rem]"
                >
                  <span
                    aria-hidden="true"
                    className={`size-2.5 shrink-0 rounded-full border-2 ${item.done ? 'border-ok bg-ok' : 'border-muted'}`}
                  />
                  <span className="min-w-0 break-words">
                    {item.title}
                    {item.done && <span className="sr-only">, {texts.learn.done}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </aside>
  );
}

const box = 'border-box-line bg-box rounded-2xl border px-4 py-3 sm:px-6 sm:py-4';

/** Una sección para leer: se pliega. */
export function SectionBox({
  title,
  count,
  state,
  children,
}: {
  title: string;
  count: ReactNode;
  /** Cómo está el módulo, si se abre con un pago. */
  state?: ReactNode;
  children: ReactNode;
}) {
  return (
    <details open className={`group ${box}`}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="min-w-0 text-xl font-bold break-words">{title}</h2>
          {state}
        </span>
        <span className="text-muted shrink-0 text-[0.9375rem] font-semibold tabular-nums">
          {count}
        </span>
        <ChevronDown
          aria-hidden="true"
          className="text-muted size-5 shrink-0 transition-transform group-open:rotate-180"
        />
      </summary>
      {children}
    </details>
  );
}

/** La misma caja, abierta para cambiarla. */
export const EditBox = ({ children, ...drag }: ComponentProps<'section'>) => (
  <section {...drag} className={`${box} grid gap-3`}>
    {children}
  </section>
);

/** Lo que se ve de un elemento en su renglón. Con `to` se abre; con `onOpen`, se edita. */
export function ItemLine({
  id,
  type,
  title,
  notes,
  to,
  onOpen,
  done = false,
  locked = false,
  isNew = false,
  children,
}: {
  id: string;
  type: ItemType;
  title: string;
  notes: ReactNode;
  to?: string | null;
  onOpen?: (() => void) | null;
  done?: boolean;
  locked?: boolean;
  isNew?: boolean;
  children?: ReactNode;
}) {
  const Icon = done ? Check : locked ? Lock : icons[type];
  // El renglón entero abre el elemento
  const whole = 'text-left font-semibold break-words after:absolute after:inset-0 hover:underline';
  return (
    <div
      id={`elemento-${id}`}
      className={`flex scroll-mt-24 flex-wrap items-center justify-between gap-x-3 ${children ? 'max-sm:pb-2.5' : ''}`}
    >
      <div className="relative flex min-h-14 min-w-0 flex-1 basis-52 items-center gap-3.5 rounded-lg py-2.5">
        <span
          aria-hidden="true"
          className={`grid size-9.5 shrink-0 place-items-center rounded-[7px] ${done ? 'bg-ok text-surface' : locked ? 'bg-chip text-lock' : 'bg-chip text-brand-ink'}`}
        >
          <Icon className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-2">
            {to ? (
              <Link to={to} className={`${whole} no-underline`}>
                {title}
              </Link>
            ) : onOpen ? (
              <button type="button" onClick={onOpen} className={whole}>
                {title}
              </button>
            ) : (
              <span className="font-semibold break-words">{title}</span>
            )}
            {isNew && (
              <span className="bg-accent text-on-accent rounded-full px-2 text-[0.8125rem] font-bold">
                {texts.learn.isNew}
              </span>
            )}
          </p>
          <div className={`text-[0.9375rem] ${locked ? 'text-lock' : 'text-muted'}`}>{notes}</div>
        </div>
      </div>
      {children}
    </div>
  );
}
