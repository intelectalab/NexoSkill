/**
 * El texto con formato se guarda como texto simple con marcas, nunca como HTML. Bloques, separados por una línea en blanco:
 *   # Título · ## Subtítulo · - lista · 1. lista · > cita · | tabla | · ![qué se ve](imagen:…) · [[archivo:…|nombre]]
 *   [[video:https://…]] · [[sitio:https://…]] lo de otro sitio, de los permitidos
 *   [[video:…|nombre]] un video subido · [[audio:https://…|nombre]] un audio que está en otro sitio
 *   ::: aviso … ::: · ::: aviso informacion … ::: · ::: columnas … +++ … ::: · ``` código ```
 * Dentro de una línea:
 *   \(\frac{1}{2}\) una fórmula de LaTeX · **negrita** · *cursiva* · {_subrayado_} · [texto](https://…) · `x^2 + 1` · {br} · \* para escribir el signo tal cual
 */
export interface Run {
  text: string;
  bold?: true;
  italic?: true;
  under?: true;
  /** https://… o curso:identificador, otra parte del mismo curso. */
  href?: string;
}
/** Con `latex`, la fórmula está escrita entre \( y \); si no, entre comillas invertidas. */
export type Inline = Run | { formula: string; latex?: true } | { line: true };

export type ImageSize = 'chica' | 'mediana' | 'grande';
export type ImagePlace = 'izquierda' | 'centro' | 'derecha';
export interface ImageBlock {
  type: 'image';
  /** imagen:identificador o dibujo:nombre */
  ref: string;
  alt: string;
  size: ImageSize;
  place: ImagePlace;
  /** Autor y licencia, si no es propia. */
  credit: string;
}
export interface FileBlock {
  /** «movie»: un video subido. Uno de otro sitio es «video». */
  type: 'file' | 'audio' | 'movie';
  /** De un audio enlazado, su dirección. */
  id: string;
  name: string;
}
export interface VideoBlock {
  type: 'video';
  url: string;
}
/** Algo de otro sitio, como un Genially o un mapa. Se guarda solo su dirección. */
export interface SiteBlock {
  type: 'site';
  url: string;
}
export type Embed = ImageBlock | FileBlock | VideoBlock | SiteBlock;
/** Sin nada escrito, «warn»: es como se ven los avisos de siempre. */
export const tones = { warn: '', info: 'informacion', ok: 'correcto', bad: 'atencion' } as const;
export type Tone = keyof typeof tones;
export interface ListBlock {
  type: 'list';
  ordered: boolean;
  start: number;
  items: { of: Inline[]; inside: ListBlock[] }[];
}
export type Block =
  | { type: 'heading'; level: 1 | 2; of: Inline[] }
  | { type: 'paragraph'; of: Inline[] }
  | ListBlock
  | { type: 'quote'; of: Inline[][] }
  | { type: 'table'; header: boolean; rows: Inline[][][] }
  | { type: 'callout'; tone: Tone; of: Block[] }
  | { type: 'columns'; of: Block[][] }
  | { type: 'code'; text: string }
  | Embed;

/** Un bloque y cómo estaba escrito: lo que nadie toca se guarda igual, letra por letra. */
export interface Read {
  block: Block;
  source: string;
}

const ID = '(?:s-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
export const ESCAPABLE = '\\\\`*_{}\\[\\]#>|:!+\\-0-9';
/** Cualquier cosa, sin partir un signo escrito tal cual. */
const ANY = `(?:\\\\.|[^\\\\])`;
const WORD = `[\\p{L}\\p{N}_*]`;

const TOKEN = new RegExp(
  [
    '\\\\\\((.+?)\\\\\\)',
    `\\\\([${ESCAPABLE}])`,
    '`([^`]+)`',
    `\\*\\*(?=\\S)(${ANY}+?)(?<=\\S)\\*\\*(?!\\*)`,
    `\\{\\*(${ANY}+?)\\*\\}`,
    `\\{_(${ANY}+?)_\\}`,
    `(?<!${WORD})\\*(?=[^\\s*]|\\*\\*)(${ANY}+?)(?<=\\S)\\*(?!${WORD})`,
    '(\\{br\\})',
    `\\[((?:\\\\.|[^\\\\\\]])+)\\]\\((https:\\/\\/[^\\s)]+|curso:${ID})\\)`,
    '(https:\\/\\/[^\\s<>"\\\\]*[^\\s<>"\\\\.,;:!?)\\]}*])',
  ].join('|'),
  'gu',
);

type Marks = Omit<Run, 'text'>;

/** Junta los trozos seguidos que se ven igual. */
export function join(runs: Inline[]): Inline[] {
  const out: Inline[] = [];
  for (const run of runs) {
    const last = out.at(-1);
    if ('text' in run) {
      if (run.text === '') continue;
      if (
        last &&
        'text' in last &&
        last.bold === run.bold &&
        last.italic === run.italic &&
        last.under === run.under &&
        last.href === run.href
      ) {
        out[out.length - 1] = { ...last, text: last.text + run.text };
        continue;
      }
    }
    out.push(run);
  }
  return out;
}

function readLine(text: string, marks: Marks): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const match of text.matchAll(TOKEN)) {
    out.push({ ...marks, text: text.slice(last, match.index) });
    const [all, latex, escaped, formula, bold, inWord, under, italic, line, label, href, bare] =
      match;
    if (latex !== undefined) out.push({ formula: latex, latex: true });
    else if (escaped !== undefined) out.push({ ...marks, text: escaped });
    else if (formula !== undefined) out.push({ formula });
    else if (bold !== undefined) out.push(...readLine(bold, { ...marks, bold: true }));
    else if (under !== undefined) out.push(...readLine(under, { ...marks, under: true }));
    else if (line !== undefined) out.push({ line: true });
    else if (href !== undefined)
      out.push(...readLine(label ?? '', { ...marks, href }).filter((r) => !('line' in r)));
    // Dentro de un enlace, la dirección es solo su texto
    else if (bare !== undefined) out.push({ ...marks, href: marks.href ?? bare, text: bare });
    else out.push(...readLine(inWord ?? italic ?? '', { ...marks, italic: true }));
    last = match.index + all.length;
  }
  out.push({ ...marks, text: text.slice(last) });
  return out;
}

/** Una o más líneas. */
export const readInline = (text: string): Inline[] =>
  join(
    text
      // Una fórmula puede ocupar varios renglones
      .replace(/\\\(.+?\\\)/gs, (all) => all.replace(/\s*\n\s*/g, ' '))
      .split('\n')
      .flatMap((l, i) => [...(i > 0 ? [{ line: true as const }] : []), ...readLine(l, {})]),
  );

const ITEM = /^(\s*)(?:([-*])|(\d{1,9})[.)])\s+(.*)$/;

function readList(lines: string[]): ListBlock | null {
  const root: ListBlock[] = [];
  const open: ListBlock[] = [];
  for (const line of lines) {
    const found = ITEM.exec(line);
    if (!found) return null;
    const ordered = found[3] !== undefined;
    const level = Math.min(open.length, Math.floor((found[1] ?? '').length / 2));
    open.length = Math.min(open.length, level + 1);
    let list = open[level];
    if (list && list.ordered !== ordered) {
      if (level === 0) return null;
      open.length = level;
      list = undefined;
    }
    if (!list) {
      list = { type: 'list', ordered, start: ordered ? Number(found[3]) : 1, items: [] };
      if (level === 0) root.push(list);
      else open[level - 1]?.items.at(-1)?.inside.push(list);
      open.push(list);
    }
    list.items.push({ of: readInline(found[4] ?? ''), inside: [] });
  }
  return root[0] ?? null;
}

const splitRow = (line: string) => {
  const cells: string[] = [''];
  for (const part of line.slice(1, -1).match(/\\\(.*?\\\)|\\.|`[^`]*`|\||[^\\|`]+|[\\`]/gu) ?? [])
    if (part === '|') cells.push('');
    else cells[cells.length - 1] += part;
  return cells.map((c) => c.trim());
};

function readTable(lines: string[]): Block | null {
  if (!lines.every((l) => /^\|\s.*\s\|$/.test(l) || /^\|(-{3,}\|)+$/.test(l))) return null;
  const header = /^\|(-{3,}\|)+$/.test(lines[1] ?? '');
  const rows = lines.filter((_, i) => !(header && i === 1)).map(splitRow);
  const width = Math.max(...rows.map((r) => r.length));
  if (width < 2 && rows.length < 2) return null;
  return {
    type: 'table',
    header,
    rows: rows.map((r) => Array.from({ length: width }, (_, i) => readInline(r[i] ?? ''))),
  };
}

const IMAGE = new RegExp(
  `^!\\[((?:\\\\.|[^\\\\\\]])*)\\]\\((imagen:${ID}|dibujo:[a-z-]+)(?: (chica|mediana|grande))?(?: (izquierda|centro|derecha))?(?: "([^"]*)")?\\)$`,
  'u',
);
const FILE = new RegExp(
  `^\\[\\[(?:(archivo|audio|video):(${ID})|(audio):(https:\\/\\/[^\\s\\]|]+))\\|([^\\]\\n]*)\\]\\]$`,
);
const SITE = /^\[\[sitio:(https:\/\/[^\s\]]+)\]\]$/;
const VIDEO = /^\[\[video:(https:\/\/[^\s\]]+)\]\]$/;
const unescape = (text: string) => text.replace(new RegExp(`\\\\([${ESCAPABLE}])`, 'g'), '$1');

function readBlock(text: string): Block {
  const heading = /^(#{1,2})\s+(.*)$/.exec(text);
  if (heading && !text.includes('\n'))
    return { type: 'heading', level: heading[1] === '#' ? 1 : 2, of: readInline(heading[2] ?? '') };

  const image = IMAGE.exec(text);
  if (image)
    return {
      type: 'image',
      alt: unescape(image[1] ?? ''),
      ref: image[2] ?? '',
      size: (image[3] as ImageSize | undefined) ?? 'grande',
      place: (image[4] as ImagePlace | undefined) ?? 'centro',
      credit: image[5] ?? '',
    };
  const file = FILE.exec(text);
  if (file)
    return {
      type: file[1] === 'archivo' ? 'file' : file[1] === 'video' ? 'movie' : 'audio',
      id: file[2] ?? file[4] ?? '',
      name: file[5] ?? '',
    };
  const video = VIDEO.exec(text);
  if (video) return { type: 'video', url: video[1] ?? '' };
  const site = SITE.exec(text);
  if (site) return { type: 'site', url: site[1] ?? '' };

  const lines = text.split('\n');
  const list = readList(lines);
  if (list) return list;
  if (lines.every((l) => /^>( |$)/.test(l))) {
    const inside = lines.map((l) => l.slice(2)).join('\n');
    return { type: 'quote', of: inside.split(/\n{2,}/).map(readInline) };
  }
  return readTable(lines) ?? { type: 'paragraph', of: readInline(text) };
}

/** Dónde termina lo que se abrió en esa línea. */
function closing(lines: string[], from: number, close: string): number {
  let depth = 0;
  for (let i = from + 1; i < lines.length; i++) {
    const line = lines[i]?.trimEnd() ?? '';
    if (close === ':::' && /^::: \w/.test(line)) depth++;
    else if (line === close && depth-- === 0) return i;
  }
  return -1;
}

export function readBlocks(text: string): Read[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const out: Read[] = [];
  let loose: string[] = [];
  const flush = () => {
    const source = loose.join('\n');
    if (source.trim() !== '') out.push({ block: readBlock(source.trim()), source });
    loose = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (line === '') {
      flush();
      continue;
    }
    const opens =
      loose.length > 0
        ? null
        : /^(?:(```)|::: (aviso|columnas)(?: (informacion|correcto|atencion))?)\s*$/.exec(line);
    const end = opens ? closing(lines, i, opens[1] ?? ':::') : -1;
    if (!opens || end === -1) {
      loose.push(line);
      continue;
    }
    const inside = lines.slice(i + 1, end);
    const source = lines.slice(i, end + 1).join('\n');
    if (opens[1]) out.push({ block: { type: 'code', text: inside.join('\n') }, source });
    else if (opens[2] === 'aviso') {
      const tone = (Object.keys(tones) as Tone[]).find((k) => tones[k] === opens[3]) ?? 'warn';
      out.push({ block: { type: 'callout', tone, of: blocksOf(inside.join('\n')) }, source });
    } else out.push({ block: { type: 'columns', of: readColumns(inside) }, source });
    i = end;
  }
  flush();
  return out;
}

const blocksOf = (text: string) => readBlocks(text).map((r) => r.block);

function readColumns(lines: string[]): Block[][] {
  const columns: string[][] = [[]];
  let code = false;
  for (const line of lines) {
    if (line.trimEnd() === '```') code = !code;
    if (line.trimEnd() === '+++' && !code) columns.push([]);
    else columns.at(-1)?.push(line);
  }
  return columns.map((c) => blocksOf(c.join('\n')));
}

const words = (of: Inline[]): string =>
  of
    .map((r) => ('text' in r ? r.text : 'formula' in r ? (r.latex ? 'fórmula' : r.formula) : '\n'))
    .join('');

const plainBlock = (b: Block): string => {
  switch (b.type) {
    case 'heading':
    case 'paragraph':
      return words(b.of);
    case 'list':
      return b.items.map((i) => [words(i.of), ...i.inside.map(plainBlock)].join('\n')).join('\n');
    case 'quote':
      return b.of.map(words).join('\n');
    case 'table':
      return b.rows.map((r) => r.map(words).join(', ')).join('\n');
    case 'callout':
      return b.of.map(plainBlock).join('\n');
    case 'columns':
      return b.of.flat().map(plainBlock).join('\n');
    case 'code':
      return b.text;
    case 'image':
      return b.alt;
    case 'file':
    case 'audio':
    case 'movie':
      return b.name;
    case 'video':
    case 'site':
      return '';
  }
};

/** Dónde va cada figura de una pregunta. */
const FIGURE = /\[\[figura \d\]\]/g;

/** Un texto sin las marcas de formato, para leerlo en voz alta o mostrarlo en una tarjeta. */
export const plain = (text: string) =>
  readBlocks(text.replace(FIGURE, ''))
    .map((r) => plainBlock(r.block))
    .filter((t) => t !== '')
    .join('\n');
