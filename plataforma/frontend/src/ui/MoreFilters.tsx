import type { ReactNode } from 'react';

import { texts as t } from './listTexts';

/** Los filtros que no caben a la vista. Se abre solo si alguno está puesto: una lista filtrada nunca lo esconde. */
export function MoreFilters({ used, children }: { used: boolean; children: ReactNode }) {
  return (
    <details open={used} className="-mt-3">
      <summary className="text-brand-ink min-h-11 cursor-pointer content-center justify-self-start font-semibold">
        {t.filters}
      </summary>
      <div className="tools pt-2">{children}</div>
    </details>
  );
}
