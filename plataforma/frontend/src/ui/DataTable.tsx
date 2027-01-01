import { ChevronDown } from 'lucide-react';
import { Fragment, type MouseEvent, type ReactNode, useState } from 'react';

import { texts as t } from './listTexts';
import { SortHead } from './SortHead';

export interface Column<T> {
  key: string;
  name: string;
  cell: (row: T) => ReactNode;
  /** Se puede ordenar por ella. */
  sorts?: boolean;
  /** Un monto: a la derecha, para comparar de un vistazo. */
  amount?: boolean;
  /** Se queda en el teléfono, aunque aquí se haya quitado. */
  phone?: boolean;
}

const cell = 'border-line border-b py-3 pr-2 align-top last:pr-0 md:pr-3';

/**
 * Una lista en columnas. En el teléfono es la misma tabla con las que caben, y el resto se abre al tocar el renglón:
 * ningún dato ni acción se pierde.
 */
export function DataTable<T extends { id: string }>({
  label,
  rows,
  columns,
  chosen,
  sort,
  onSort,
  titleOf,
  actions,
}: {
  label: string;
  rows: T[];
  /** La primera nombra el renglón y va siempre. */
  columns: Column<T>[];
  /** Las que se ven, por su clave. */
  chosen: string[];
  sort: { by: string; down: boolean };
  onSort: (next: { by: string; down: boolean }) => void;
  /** Cómo se llama ese renglón, para quien lo escucha. */
  titleOf: (row: T) => string;
  actions?: (row: T) => ReactNode;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [first, ...rest] = columns;
  const shown = rest.filter((c) => c.phone || chosen.includes(c.key));
  const place = (c: Column<T>) =>
    `${c.phone ? '' : 'max-md:hidden'} ${chosen.includes(c.key) ? '' : 'md:hidden'} ${c.amount ? 'text-right tabular-nums' : ''}`;
  const head = (c: Column<T>, className = '') => {
    const on = sort.by === c.key;
    return (
      <th
        key={c.key}
        scope="col"
        aria-sort={on ? (sort.down ? 'descending' : 'ascending') : undefined}
        className={`${cell} py-1! align-middle! font-semibold ${className}`}
      >
        {c.sorts ? (
          <SortHead
            name={c.name}
            on={on}
            down={sort.down}
            onSort={() => onSort({ by: c.key, down: on && !sort.down })}
          />
        ) : (
          c.name
        )}
      </th>
    );
  };
  if (!first) return null;
  const inside = rest.filter((c) => !c.phone);
  const folds = inside.length > 0 || actions !== undefined;
  // Un enlace o un botón de adentro hace lo suyo; en cualquier otra parte, el renglón se abre
  const toggle = (id: string) => (e: MouseEvent) => {
    if (folds && !(e.target as Element).closest('a, button, label, input'))
      setOpen(open === id ? null : id);
  };
  return (
    <div className="sheeted overflow-x-auto">
      <table aria-label={label} className="w-full text-left">
        <thead className="text-muted text-[0.9375rem]">
          <tr>
            {head(first)}
            {shown.map((c) => head(c, place(c)))}
            {actions && (
              <th scope="col" className={`${cell} max-md:hidden`}>
                <span className="sr-only">{t.actions}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <Fragment key={row.id}>
              <tr onClick={toggle(row.id)}>
                <th scope="row" className={`${cell} font-normal`}>
                  <span className="flex items-start">
                    {folds && (
                      <button
                        type="button"
                        aria-expanded={open === row.id}
                        aria-label={t.open(titleOf(row))}
                        onClick={() => setOpen(open === row.id ? null : row.id)}
                        className="-my-2 -ml-2 grid size-10 shrink-0 place-items-center md:hidden"
                      >
                        <ChevronDown
                          aria-hidden="true"
                          className={`size-5 ${open === row.id ? 'rotate-180' : ''}`}
                        />
                      </button>
                    )}
                    <span className="min-w-0 break-words">{first.cell(row)}</span>
                  </span>
                </th>
                {shown.map((c) => (
                  <td key={c.key} className={`${cell} break-words ${place(c)}`}>
                    {c.cell(row)}
                  </td>
                ))}
                {actions && (
                  <td className={`${cell} py-1.5! pr-0! max-md:hidden`}>
                    <span className="flex flex-wrap justify-end gap-2">{actions(row)}</span>
                  </td>
                )}
              </tr>
              {open === row.id && (
                <tr className="md:hidden">
                  <td
                    colSpan={1 + rest.filter((c) => c.phone).length}
                    className="border-line border-b pb-4"
                  >
                    <dl className="grid gap-2">
                      {inside.map((c) => {
                        const value = c.cell(row);
                        return (
                          value !== null &&
                          value !== '' && (
                            <div
                              key={c.key}
                              className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3"
                            >
                              <dt className="text-muted">{c.name}</dt>
                              <dd className="break-words">{value}</dd>
                            </div>
                          )
                        );
                      })}
                    </dl>
                    {actions && <div className="flex flex-wrap gap-2 pt-3">{actions(row)}</div>}
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
