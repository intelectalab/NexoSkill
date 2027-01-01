import { readSource } from '../../participation/players';
import { plain } from '../../ui/plain';
import { type Image, lookOf } from '../images';
import { clueTexts as t } from './clueTexts';

/** Un audio o un video: subido aquí, o en otro sitio con su dirección. */
export interface Clip {
  id?: string;
  name?: string;
  /** Null: todavía no se puede abrir. */
  url?: string | null;
}
/** Lo que acompaña a una pista, o la reemplaza. */
export interface Media {
  image?: (Image & { say?: string }) | undefined;
  audio?: Clip | undefined;
  video?: Clip | undefined;
}
/** Una pista: texto, medios o las dos cosas. */
export interface Clue {
  text: string;
  media?: Media | undefined;
}

const SOUND = /\.(mp3|m4a|aac|ogg|oga|opus|wav|webm)$/i;

/** Lo que se pegó. Al guardar, quien decide es el servidor. */
export function readClip(pasted: string): Media | null {
  const text = pasted.trim();
  if (!/^https:\/\/\S+$/.test(text)) return null;
  if (readSource(text) !== null) return { video: { url: text } };
  try {
    return SOUND.test(new URL(text).pathname) ? { audio: { url: text } } : null;
  } catch {
    return null;
  }
}

export const isEmpty = (media: Media | undefined) =>
  !media || (!media.image && !media.audio && !media.video);

/** Sin dejar el sitio vacío: una pista de puro texto se guarda como siempre. */
export const withMedia = <T extends object>(
  row: T,
  media: Media | undefined,
): T & { media?: Media } => {
  const { media: _, ...rest } = row as T & { media?: Media };
  void _;
  if (isEmpty(media)) return rest as T;
  return {
    ...(rest as T),
    media: Object.fromEntries(Object.entries(media ?? {}).filter(([, v]) => v !== undefined)),
  };
};

/** Sin tildes ni mayúsculas, pero con su eñe. */
export const bare = (text: string) =>
  text
    .normalize('NFD')
    .replace(/n\u0303/gi, '\u0000')
    .replace(/\p{M}/gu, '')
    .replaceAll('\u0000', 'ñ')
    .toLowerCase();

/** ¿Ese texto dice la respuesta? «pumas» también dice «puma»; de una muy corta, solo la palabra entera. */
export function tells(said: string, answer: string | undefined): boolean {
  const wanted = bare(plain(answer ?? '')).trim();
  if (wanted === '') return false;
  const safe = wanted.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const end = [...wanted].length > 3 ? '' : '(?![\\p{L}\\p{N}])';
  return new RegExp(`(?<![\\p{L}\\p{N}])${safe}${end}`, 'u').test(bare(said));
}

/** Cómo se nombra una pista en voz alta: lo escrito, qué se ve o, si solo suena, cuál es de la lista. */
export function nameOf({ text, media }: Clue, at: number): string {
  const image = media?.image;
  const alt = image ? lookOf(image).alt : '';
  const words = [plain(text), alt === text ? '' : alt].filter((x) => x !== '').join(', ');
  if (words !== '') return words;
  if (image) return t.imageOf(at + 1);
  if (media?.audio) return t.soundOf(at + 1);
  return media?.video ? t.videoOf(at + 1) : '';
}
/** La de una ficha de una lista. */
export const chipName = (chips: (Clue & { id: string })[], id: string | undefined) => {
  const at = chips.findIndex((c) => c.id === id);
  const chip = chips[at];
  return chip ? nameOf(chip, at) : '';
};
