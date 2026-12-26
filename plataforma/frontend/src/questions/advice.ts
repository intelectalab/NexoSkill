const outside = (text: string) =>
  text.replace(/\*\*.+?\*\*|\\\(.+?\\\)/gs, (all) => ' '.repeat(all.length));

/** Si lo que se pide lleva un «no» o «excepto» sin destacar: cuál, y el texto con esa palabra en negrita. */
export function emphasized(stem: string): { word: string; text: string } | null {
  const bare = outside(stem.trimEnd());
  // Lo que se pide es la última oración
  const from = Math.max(0, ...[...bare.matchAll(/[.;:]\s+|¿/g)].map((m) => m.index + m[0].length));
  const found = /(?<![\p{L}\p{N}])(?:no|excepto|salvo)(?![\p{L}\p{N}])/iu.exec(bare.slice(from));
  if (!found) return null;
  const at = from + found.index;
  const word = found[0];
  return { word, text: `${stem.slice(0, at)}**${word}**${stem.slice(at + word.length)}` };
}
