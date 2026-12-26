/** La explicación de un tema, y su ejemplo: lo que sigue a un subtítulo «Ejemplo», hasta el próximo título. */
export function ideaOf(concept: string): { idea: string; example: string } {
  const lines = concept.split('\n');
  const from = lines.findIndex((line) => /^##\s+ejemplos?\s*:?\s*$/i.test(line));
  if (from < 0) return { idea: concept.trim(), example: '' };
  const next = lines.findIndex((line, i) => i > from && /^##?\s/.test(line));
  const to = next < 0 ? lines.length : next;
  return {
    idea: [...lines.slice(0, from), ...lines.slice(to)].join('\n').trim(),
    example: lines
      .slice(from + 1, to)
      .join('\n')
      .trim(),
  };
}
