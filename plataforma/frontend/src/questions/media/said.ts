import { type Embed, readBlocks } from '../../ui/text/read';
import { writeBlock } from '../../ui/text/write';

/**
 * Un texto corto con audios, videos o imágenes: el texto tal como se escribió y, después, cada uno en su renglón con las
 * marcas de siempre (ui/text/read.ts). Uno sin nada de eso es exactamente el texto de antes.
 */
const LINE = /^(?:!\[.*\]\((?:imagen|dibujo):.*\)|\[\[(?:archivo|audio|video|sitio):.*\]\])$/;

const embedIn = (line: string): Embed | null => {
  if (!LINE.test(line.trim())) return null;
  const block = readBlocks(line.trim())[0]?.block;
  return block && ['image', 'file', 'audio', 'movie', 'video', 'site'].includes(block.type)
    ? (block as Embed)
    : null;
};

export type Part = { text: string } | { embed: Embed };

/** En el orden en que está, para mostrarlo. */
export function partsOf(said: string): Part[] {
  const out: Part[] = [];
  for (const line of said.split('\n')) {
    const embed = embedIn(line);
    const last = out.at(-1);
    if (embed) out.push({ embed });
    else if (last && 'text' in last) last.text += `\n${line}`;
    else out.push({ text: line });
  }
  return out.filter((p) => 'embed' in p || p.text.trim() !== '');
}

/** Para editarlo: el texto por un lado y lo que lleva debajo por el otro. */
export function split(said: string): { text: string; media: Embed[] } {
  const lines = said.split('\n');
  const media: Embed[] = [];
  while (lines.length > 0) {
    const last = lines.at(-1) ?? '';
    const embed = embedIn(last);
    if (embed) media.unshift(embed);
    else if (last.trim() !== '' || media.length === 0) break;
    // El renglón vacío que separa del texto; los demás los escribió la persona
    lines.pop();
    if (!embed && embedIn(lines.at(-1) ?? '') === null) break;
  }
  return { text: lines.join('\n'), media };
}

export const joined = (text: string, media: Embed[]): string =>
  [...(text === '' ? [] : [text]), ...media.map(writeBlock)].join('\n\n');

export const hasMedia = (said: string) => partsOf(said).some((p) => 'embed' in p);
