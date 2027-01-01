import { ArrowUp } from 'lucide-react';

import { texts as t } from './listTexts';

/** El título de una columna por la que se puede ordenar. La flecha dice hacia dónde. */
export function SortHead({
  name,
  on,
  down,
  onSort,
}: {
  name: string;
  /** Es la que ordena ahora. */
  on: boolean;
  down: boolean;
  onSort: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={t.sortBy(name)}
      aria-pressed={on}
      onClick={onSort}
      className="hover:text-ink aria-pressed:text-ink inline-flex min-h-9 items-center gap-1 text-left font-semibold"
    >
      {name}
      {on && <ArrowUp aria-hidden="true" className={`size-4 ${down ? 'rotate-180' : ''}`} />}
    </button>
  );
}
