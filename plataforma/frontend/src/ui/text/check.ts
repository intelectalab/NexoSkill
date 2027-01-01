import { type Block, readBlocks } from './read';
import { texts } from './texts';

const t = texts.source;

/** Lo que admite el editor dentro de un aviso o de una columna. */
const INSIDE: Block['type'][] = [
  'paragraph',
  'heading',
  'list',
  'quote',
  'image',
  'file',
  'audio',
  'movie',
  'video',
  'site',
];
const named = { table: t.table, code: t.code, callout: t.callout, columns: t.columns };

/** Por qué lo escrito a mano no se podría leer, y en qué línea. Null: está bien. */
export function problemIn(text: string): string | null {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  let open: { line: number; mark: string; parts: number } | null = null;
  let code: number | null = null;
  for (const [i, raw] of lines.entries()) {
    const line = raw.trimEnd();
    const at = i + 1;
    if (line === '```') code = code === null ? at : null;
    if (code !== null || line === '```') continue;
    if (/^:::\s*\S/.test(line)) {
      if (!/^::: (aviso( (informacion|correcto|atencion))?|columnas)$/.test(line))
        return t.unknown(at, line);
      if (open) return t.nested(at);
      open = { line: at, mark: line, parts: 1 };
    } else if (line === '+++') {
      if (open?.mark !== '::: columnas') return t.loose(at, line);
      if (++open.parts > 3) return t.many(at);
    } else if (line === ':::') {
      if (!open) return t.loose(at, line);
      if (open.mark === '::: columnas' && open.parts < 2) return t.few(open.line);
      open = null;
    } else if (
      /^(!\[.*\]\((imagen|dibujo):|\[\[(archivo|audio|video|sitio):)/.test(line) &&
      readBlocks(line)[0]?.block.type === 'paragraph'
    )
      return t.broken(at);
  }
  if (code !== null) return t.unclosed(code, '```', '```');
  if (open) return t.unclosed(open.line, open.mark, ':::');

  let from = 0;
  for (const { block, source } of readBlocks(text)) {
    const at = text.replace(/\r\n?/g, '\n').indexOf(source, from);
    from = at + source.length;
    const inside =
      block.type === 'callout' ? block.of : block.type === 'columns' ? block.of.flat() : [];
    const wrong = inside.find((b) => !INSIDE.includes(b.type));
    if (wrong)
      return t.notInside(
        text.slice(0, at).split('\n').length,
        named[wrong.type as keyof typeof named],
      );
  }
  return null;
}
