import type { Topic } from './api';

/**
 * Las categorías del banco como opciones de una lista: cada una debajo de la que la contiene. En el código y en la base
 * una categoría se llama «topic» o «skill»: es lo mismo.
 */
export const categoryOptions = (
  topics: Pick<Topic, 'id' | 'title' | 'depth' | 'all'>[],
  { counts = true }: { counts?: boolean } = {},
): Record<string, string> =>
  Object.fromEntries(
    topics.map((x) => [
      x.id,
      // Un espacio común se pierde dentro de una lista
      `${'\u00a0\u00a0\u00a0'.repeat(x.depth ?? 0)}${x.title}${counts && x.all !== undefined ? ` (${String(x.all)})` : ''}`,
    ]),
  );

/** «Matemática › Álgebra», una sola vez: en una de las primeras, `unit` es su mismo nombre. */
export const categoryPath = ({ path, unit, title }: Pick<Topic, 'path' | 'unit' | 'title'>) =>
  path ?? (unit === title || unit === '' ? title : `${unit} › ${title}`);

/** Esta y todas las que tiene dentro. */
export const branchOf = (topics: Pick<Topic, 'id' | 'parent'>[], id: string): string[] => {
  const inside = [id];
  for (const x of topics) if (x.parent && inside.includes(x.parent)) inside.push(x.id);
  return inside;
};
