import { ChevronDown } from 'lucide-react';
import { type ReactNode, useId } from 'react';

/** Una parte de los ajustes: su nombre, lo que tiene puesto en una línea y, al abrirla, sus campos. */
export function Part({
  id,
  name,
  sum,
  open,
  onToggle,
  children,
}: {
  id: string;
  name: string;
  sum: string;
  open: boolean;
  onToggle: () => void;
  /** Null: todavía no se abrió. */
  children: ReactNode;
}) {
  const inside = useId();
  return (
    <section id={id} className="scroll-mt-20">
      <div className="hover:bg-soft relative flex min-h-14 items-center gap-3 px-5 py-2.5">
        <div className="grid min-w-0 flex-1 gap-x-6 sm:grid-cols-[14rem_minmax(0,1fr)] sm:items-center">
          <h2 className="text-lg font-bold">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={inside}
              aria-describedby={`${inside}-sum`}
              onClick={onToggle}
              className="text-left after:absolute after:inset-0"
            >
              {name}
            </button>
          </h2>
          <p id={`${inside}-sum`} className="text-muted text-[0.9375rem] break-words">
            {sum}
          </p>
        </div>
        <ChevronDown
          aria-hidden="true"
          className={`text-muted size-5 shrink-0 motion-safe:transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </div>
      <div id={inside} hidden={!open} className={open ? 'grid gap-5 px-5 pt-2 pb-6' : ''}>
        {children}
      </div>
    </section>
  );
}
