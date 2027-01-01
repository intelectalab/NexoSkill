import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import type { ReactNode } from 'react';

import { useSay } from '../../template';
import { Button } from '../../ui/Button';
import { texts } from '../texts';

const t = texts.form;

/** Lista de filas de un formulario, con agregar, quitar y, si el orden importa, subir y bajar. */
export function Rows({
  label,
  hint,
  error,
  count,
  min,
  max,
  add,
  onAdd,
  onRemove,
  onMove,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | undefined;
  count: number;
  min: number;
  max: number;
  add: string;
  onAdd: () => void;
  onRemove: (at: number) => void;
  onMove?: (from: number, to: number) => void;
  children: (at: number) => ReactNode;
}) {
  const say = useSay();
  const icon =
    'hover:bg-soft grid size-10 sm:size-11 place-items-center rounded-full disabled:opacity-30';
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-1 font-semibold">{say(label)}</legend>
      {hint && <p className="text-muted">{say(hint)}</p>}
      {error && (
        <p className="text-bad font-semibold" aria-invalid="true">
          {error}
        </p>
      )}
      <ol className="grid gap-3">
        {Array.from({ length: count }, (_, i) => (
          <li
            key={i}
            className="border-line relative items-start gap-2 rounded-xl border p-3 sm:flex"
          >
            <div className="grid min-w-0 flex-1 gap-3">{children(i)}</div>
            {/* En un teléfono van sobre el renglón de la etiqueta, para no angostar los campos */}
            <div className="absolute top-0 right-0 flex sm:static sm:shrink-0 sm:flex-col">
              {count > min && (
                <button
                  type="button"
                  className={icon}
                  aria-label={t.removeRow(i + 1)}
                  title={t.removeRow(i + 1)}
                  onClick={() => onRemove(i)}
                >
                  <X aria-hidden="true" className="size-5" />
                </button>
              )}
              {onMove && (
                <>
                  <button
                    type="button"
                    className={icon}
                    aria-label={t.rowUp(i + 1)}
                    disabled={i === 0}
                    onClick={() => onMove(i, i - 1)}
                  >
                    <ArrowUp aria-hidden="true" className="size-5" />
                  </button>
                  <button
                    type="button"
                    className={icon}
                    aria-label={t.rowDown(i + 1)}
                    disabled={i === count - 1}
                    onClick={() => onMove(i, i + 1)}
                  >
                    <ArrowDown aria-hidden="true" className="size-5" />
                  </button>
                </>
              )}
            </div>
          </li>
        ))}
      </ol>
      {count < max && (
        <Button look="plain" className="justify-self-start" onClick={onAdd}>
          <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {add}
        </Button>
      )}
    </fieldset>
  );
}

export const moved = <T,>(list: T[], from: number, to: number): T[] => {
  const next = [...list];
  const [row] = next.splice(from, 1);
  if (row !== undefined) next.splice(to, 0, row);
  return next;
};
