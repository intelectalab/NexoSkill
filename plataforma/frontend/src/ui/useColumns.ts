import { useState } from 'react';

/** Qué columnas se ven en una lista. Lo elegido se recuerda en este equipo. */
export function useColumns(keep: string, first: string[]) {
  const [chosen, setChosen] = useState<string[]>(() => {
    try {
      const kept: unknown = JSON.parse(localStorage.getItem(keep) ?? '');
      if (Array.isArray(kept)) return kept.map(String);
    } catch {
      // Sin nada guardado, las de siempre
    }
    return first;
  });
  const choose = (next: string[]) => {
    setChosen(next);
    localStorage.setItem(keep, JSON.stringify(next));
  };
  return [chosen, choose] as const;
}

/** Un dato propio de la institución también puede ser una columna. */
export const ownColumn = (id: string) => `own:${id}`;
export const ownColumnId = (key: string) => (key.startsWith('own:') ? key.slice(4) : null);
