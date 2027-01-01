import { type Block, type Inline, join, type ListBlock, readBlocks, type Run, tones } from './read';

/** Con cuánto cuidado se escribe: primero lo más limpio, y solo si se leería distinto, con más marcas. */
interface Care {
  escape: boolean;
  /** Cursiva pegada a una palabra: {*así*} */
  braces: boolean;
}
const cares: Care[] = [
  { escape: false, braces: false },
  { escape: false, braces: true },
  { escape: true, braces: false },
  { escape: true, braces: true },
];

/** «{P}» o «{2*a}»: una variable de una pregunta nunca se escribe con barras, o dejaría de serlo. */
const VARIABLE = /(\{(?![_*])(?!br\})[^{}\\`\n]+\})/;
const escaped = (text: string, care: Care) =>
  care.escape
    ? text
        .split(VARIABLE)
        .map((part, i) => (i % 2 === 1 ? part : part.replace(/[\\`*_{}[\]|]/g, '\\$&')))
        .join('')
    : text;

type Mark = 'href' | 'bold' | 'italic' | 'under';
const marks: Mark[] = ['href', 'bold', 'italic', 'under'];

const without = (run: Run, mark: Mark) =>
  Object.fromEntries(Object.entries(run).filter(([k]) => k !== mark)) as unknown as Run;

/** Los espacios de los extremos no llevan marca: «**hola **» no se leería como negrita. */
function tidy(of: Inline[]): Inline[] {
  let runs = of.flatMap((r) =>
    'text' in r && r.href === undefined
      ? r.text
          .split(/(https:\/\/[^\s<>"\\]*[^\s<>"\\.,;:!?)\]}*])/)
          .map((text, i): Run => ({ ...r, text, ...(i % 2 === 1 ? { href: text } : {}) }))
      : [r],
  );
  for (const mark of ['bold', 'italic', 'under', 'href'] as const) {
    const has = (r: Inline | undefined) => r !== undefined && 'text' in r && r[mark] !== undefined;
    runs = runs.flatMap((r, i) => {
      if (!('text' in r) || !has(r)) return [r];
      const bare = without(r, mark);
      const before = has(runs[i - 1]) ? '' : (/^\s+/.exec(r.text)?.[0] ?? '');
      const rest = r.text.slice(before.length);
      const after = has(runs[i + 1]) ? '' : (/\s+$/.exec(rest)?.[0] ?? '');
      return [
        { ...bare, text: before },
        { ...r, text: rest.slice(0, rest.length - after.length) },
        { ...bare, text: after },
      ];
    });
    runs = join(runs);
  }
  return join(runs);
}

function writeRuns(runs: Inline[], care: Care, line: string): string {
  let out = '';
  for (let i = 0; i < runs.length;) {
    const run = runs[i];
    if (!run) break;
    if ('formula' in run) out += run.latex ? `\\(${run.formula}\\)` : `\`${run.formula}\``;
    if ('line' in run) out += line;
    if (!('text' in run)) {
      i++;
      continue;
    }
    // Por fuera va la marca que abarca más
    let best: Mark | null = null;
    let end = i + 1;
    for (const mark of marks) {
      if (run[mark] === undefined) continue;
      let to = i;
      for (let r = runs[to]; r && 'text' in r && r[mark] === run[mark]; r = runs[to]) to++;
      if (best === null || to > end) [best, end] = [mark, to];
    }
    if (best === null) {
      out += escaped(run.text, care);
      i++;
      continue;
    }
    const mark = best;
    const group = runs.slice(i, end).map((r): Inline => {
      return without(r as Run, mark);
    });
    const inside = writeRuns(join(group), care, line);
    if (mark === 'bold') out += `**${inside}**`;
    else if (mark === 'italic') out += care.braces ? `{*${inside}*}` : `*${inside}*`;
    else if (mark === 'under') out += `{_${inside}_}`;
    else {
      const only = group.length === 1 ? group[0] : undefined;
      out +=
        only && 'text' in only && only.text === run.href
          ? run.href
          : `[${inside}](${run.href ?? ''})`;
    }
    i = end;
  }
  return out;
}

/** Que un renglón no parezca una lista, un título ni una tabla. */
const guard = (text: string, care: Care) =>
  care.escape
    ? text.replace(/^(\s*)(?=(?:#{1,2}|>|-|\d+[.)])(?:\s|$)|\||:::|\+\+\+)/gm, '$1\\')
    : text;

function writeList(list: ListBlock, care: Care, depth: number): string {
  return list.items
    .flatMap((item, i) => [
      `${'  '.repeat(depth)}${list.ordered ? `${String(list.start + i)}.` : '-'} ${writeRuns(tidy(item.of), care, '{br}')}`,
      ...item.inside.map((l) => writeList(l, care, depth + 1)),
    ])
    .join('\n');
}

const inOneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

function put(block: Block, care: Care): string {
  switch (block.type) {
    case 'heading':
      return `${'#'.repeat(block.level)} ${writeRuns(tidy(block.of), care, '{br}')}`;
    case 'paragraph':
      return guard(writeRuns(tidy(block.of), care, '\n'), care);
    case 'list':
      return writeList(block, care, 0);
    case 'quote':
      return block.of.map((p) => writeRuns(tidy(p), care, '\n').replace(/^/gm, '> ')).join('\n>\n');
    case 'table': {
      const rows = block.rows.map(
        (r) =>
          `| ${r.map((c) => writeRuns(tidy(c), { ...care, escape: care.escape || c.some((x) => 'text' in x && x.text.includes('|')) }, '{br}')).join(' | ')} |`,
      );
      if (block.header) rows.splice(1, 0, `|${'---|'.repeat(block.rows[0]?.length ?? 1)}`);
      return rows.join('\n');
    }
    case 'callout':
      return `${`::: aviso ${tones[block.tone]}`.trimEnd()}\n${writeBlocks(block.of)}\n:::`;
    case 'columns':
      return `::: columnas\n${block.of.map(writeBlocks).join('\n+++\n')}\n:::`;
    case 'code':
      return `\`\`\`\n${block.text.replace(/^```\s*$/gm, "'''")}\n\`\`\``;
    case 'image': {
      const alt = inOneLine(block.alt).replace(/[\\[\]]/g, '\\$&');
      const credit = inOneLine(block.credit).replaceAll('"', '”');
      return `![${alt}](${block.ref} ${block.size} ${block.place}${credit ? ` "${credit}"` : ''})`;
    }
    case 'file':
    case 'audio':
    case 'movie': {
      const name = inOneLine(block.name.replace(/[[\]|{}`]/g, ' '));
      return `[[${{ file: 'archivo', audio: 'audio', movie: 'video' }[block.type]}:${block.id}|${name}]]`;
    }
    case 'video':
      return `[[video:${block.url}]]`;
    case 'site':
      return `[[sitio:${block.url}]]`;
  }
}

/** Para comparar si dos bloques se leen igual, sin importar en qué orden están sus datos. */
export const shape = (block: Block | undefined): string =>
  JSON.stringify(block, (_, value: unknown) =>
    Array.isArray(value) &&
    value.some((v) => v && typeof v === 'object' && ('text' in v || 'line' in v))
      ? tidy(value as Inline[]).map((r) =>
          'text' in r ? [r.text, r.bold, r.italic, r.under, r.href] : r,
        )
      : value,
  );

export function writeBlock(block: Block): string {
  const wanted = shape(block);
  let text = '';
  for (const care of cares) {
    text = put(block, care);
    const back = readBlocks(text);
    if (back.length === 1 && shape(back[0]?.block) === wanted) return text;
  }
  return text;
}

const isEmpty = (b: Block) =>
  (b.type === 'paragraph' || b.type === 'heading') &&
  b.of.every((r) => 'line' in r || ('text' in r && r.text.trim() === ''));

export const writeBlocks = (blocks: Block[]): string =>
  blocks
    .filter((b) => !isEmpty(b))
    .map(writeBlock)
    .join('\n\n');
