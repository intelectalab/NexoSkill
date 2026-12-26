import { createContext } from 'react';

import { plain } from '../ui/plain';

/** Fichas grandes, fichas en columnas o una debajo de otra. */
export type Look = 'TILES' | 'GRID' | 'LIST';

/** Hasta aquí una opción cabe en una ficha sin partirse en muchas líneas. */
const SHORT = 40;
/** Una fórmula se dibuja: su código es mucho más largo que lo que ocupa. */
const FORMULA = 'x'.repeat(12);

const letters = (text: string) =>
  [...plain(text.replace(/\\\(.+?\\\)|`[^`]+`/gs, FORMULA)).trim()].length;

/** Cómo se muestra una pregunta según lo que trae. Se calcula al dibujarla: no cambia el tipo ni la corrección. */
export function lookOf(kind: string, prompt: { options?: unknown; statements?: unknown }): Look {
  if (kind === 'tf')
    return (prompt.statements as unknown[] | undefined)?.length === 1 ? 'TILES' : 'LIST';
  if (kind !== 'single' && kind !== 'multi') return 'LIST';
  const options = (prompt.options ?? []) as { text: string }[];
  return options.every((o) => letters(o.text) <= SHORT) ? 'GRID' : 'LIST';
}

/** En kinder todo sigue como estaba. */
export const PlainContext = createContext(false);
