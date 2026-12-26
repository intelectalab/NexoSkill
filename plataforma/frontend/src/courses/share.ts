import { readSource } from '../participation/players';
import { isPackage } from '../scorm/api';
import type { ShareInput } from './api';
import { texts } from './texts';

const t = texts.share;

export interface ReadyFile {
  id: string;
  name: string;
  kind: 'document' | 'audio';
  /** Una grabación hecha aquí no tiene un nombre que diga algo. */
  recorded?: boolean;
}

const LINK = /<iframe[^>]*>(?:\s*<\/iframe>)?|https:\/\/[^\s<>"']+/gi;
const LONG = 90;

const nameOf = (file: ReadyFile) =>
  file.recorded ? t.recording : file.name.replace(/\.[a-z0-9]{2,5}$/i, '') || file.name;

const PROVIDERS = { YOUTUBE: 'YouTube', VIMEO: 'Vimeo', BUNNY: 'Bunny' } as const;

function readLink(found: string): ShareInput {
  const video = readSource(found);
  if (video) {
    const title = video.provider === 'FILE' ? t.video : t.videoOf(PROVIDERS[video.provider]);
    const settings = { text: '', url: found, no_skip: false, duration: null, pauses: [] };
    return { type: 'VIDEO', title, shared: settings };
  }
  const url = /src=["']([^"']+)/i.exec(found)?.[1] ?? found;
  let title = url;
  try {
    title = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    // Tal como lo escribió: el servidor dice qué tiene
  }
  return { type: 'LINK', title: title.slice(0, 160), url };
}

/** Lo que se va a publicar: qué es cada cosa se deduce de lo que pegó, escribió o adjuntó. */
export function readShare(text: string, files: ReadyFile[]): ShareInput[] {
  const found: string[] = [];
  const left = text.replace(LINK, (match) => {
    if (match.startsWith('<')) {
      found.push(match);
      return '';
    }
    // El punto que cierra la frase, o el paréntesis que se abrió antes, no son de la dirección
    const [, end = ''] = (match.includes('(') ? /([.,;:!?]+)$/ : /([.,;:!?)]+)$/).exec(match) ?? [];
    found.push(match.slice(0, match.length - end.length));
    return end;
  });
  const rest = /[\p{L}\p{N}]/u.test(left) ? left.trim() : '';
  const things = [
    ...found.map(readLink),
    ...files.map((file): ShareInput => ({
      type: file.kind === 'audio' ? 'AUDIO' : 'DOCUMENT',
      title: nameOf(file).slice(0, 160),
      file_id: file.id,
    })),
  ];
  const [only] = things;
  if (rest === '') return things;
  // Una línea junto a una sola cosa es cómo se llama
  if (only && things.length === 1 && rest.length <= LONG && !rest.includes('\n'))
    return [{ ...only, title: rest.replace(/:$/, '') }];
  const first = rest.split('\n')[0]?.replace(/[#*]/g, '').trim() ?? '';
  const title = first.length > 60 ? `${first.slice(0, 57).trimEnd()}…` : first || t.text;
  return [{ type: 'LABEL', title, text: rest }, ...things];
}

export const summaryOf = (items: ShareInput[]) =>
  items.map((i) => `${texts.types[i.type][0]}: ${i.title}`).join(' · ');

/** Cómo se sube un archivo, o por qué no se puede. */
export function kindOf(file: { name: string; type: string }): 'document' | 'audio' | null {
  if (isPackage(file)) return null;
  if (file.type.startsWith('video/') || /\.(mp4|mov|avi|mkv)$/i.test(file.name)) return null;
  return file.type.startsWith('audio/') || /\.(mp3|m4a|ogg|wav)$/i.test(file.name)
    ? 'audio'
    : 'document';
}
