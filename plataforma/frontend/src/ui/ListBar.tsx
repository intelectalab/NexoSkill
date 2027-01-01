import type { ReactNode } from 'react';

import { hrefOf } from '../router';
import { Button } from './Button';
import { Columns } from './Columns';
import { texts as t } from './listTexts';

/** Encima de una lista: cuántos hay y lo que se hace con ella. Es la misma en todas. */
export function ListBar({
  narrowed,
  onClear,
  columns = null,
  excel = null,
  children,
  more,
}: {
  /** Hay algún filtro puesto. */
  narrowed: boolean;
  onClear: () => void;
  columns?: Parameters<typeof Columns>[0] | null;
  /** De dónde se descarga lo filtrado, desde «/api». */
  excel?: string | null;
  /** Cuántos hay, o que no hay ninguno. */
  children: ReactNode;
  more?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p role="status" className="text-muted">
        {children}
      </p>
      <div className="flex flex-wrap gap-2.5">
        {narrowed && (
          <Button look="plain" onClick={onClear}>
            {t.clear}
          </Button>
        )}
        {columns && <Columns {...columns} />}
        {excel && (
          <a
            href={hrefOf(excel)}
            download
            className="rounded-button border-line bg-surface hover:bg-soft inline-flex min-h-11 items-center border-2 px-5 font-semibold no-underline"
          >
            {t.excel}
          </a>
        )}
        {more}
      </div>
    </div>
  );
}
