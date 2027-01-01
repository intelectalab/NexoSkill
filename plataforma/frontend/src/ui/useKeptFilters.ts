import { useState } from 'react';

import { hrefOf } from '../router';

/**
 * Los filtros de una lista: siguen puestos al volver a ella, en esta pestaña y en esta institución. No quedan para otro
 * día: una fecha de ayer escondería lo de hoy.
 */
export function useKeptFilters<T extends object>(path: string, none: T) {
  const key = `nexoskill.filtros:${hrefOf(path)}`;
  const [value, setValue] = useState<T>(() => {
    try {
      const kept: unknown = JSON.parse(sessionStorage.getItem(key) ?? '');
      if (typeof kept === 'object' && kept !== null) return { ...none, ...kept };
    } catch {
      // Sin nada guardado, como al entrar por primera vez
    }
    return none;
  });
  const keep = (next: T) => {
    setValue(next);
    sessionStorage.setItem(key, JSON.stringify(next));
  };
  return [value, keep] as const;
}
