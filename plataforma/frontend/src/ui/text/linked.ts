import { readSource } from '../../participation/players';
import type { FileBlock, SiteBlock, VideoBlock } from './read';
import { readSite, type Site } from './sites';

/** Un audio en su propia dirección: se escucha aquí mismo. */
const SOUND = /\.(mp3|m4a|ogg|oga|opus|wav|aac)$/i;

/** Lo que se pegó: un video, un audio o algo de un sitio permitido. Null: no se puede mostrar aquí. */
export function readLinked(
  pasted: string,
  sites: readonly Site[],
): VideoBlock | SiteBlock | FileBlock | null {
  const site = readSite(pasted);
  if (site && sites.includes(site.site)) return { type: 'site', url: site.url };
  // También sirve el código de inserción que dan esos sitios
  const found = (
    /<iframe[^>]*\ssrc=["']([^"']+)["']/i.exec(pasted)?.[1] ?? pasted.trim()
  ).replaceAll('&amp;', '&');
  if (!found.startsWith('https://') || /[\s\]]/.test(found)) return null;
  if (readSource(found) !== null) return { type: 'video', url: found };
  try {
    const url = new URL(found);
    if (!SOUND.test(url.pathname) || url.username !== '') return null;
    // Estos signos cerrarían la marca con que se guarda, o parecerían una variable
    const id = url.href.replace(/[[\]|{}]/g, (c) => encodeURIComponent(c));
    const name = decodeURIComponent(url.pathname.split('/').at(-1) ?? '').replace(SOUND, '');
    return { type: 'audio', id, name: name.replace(/[[\]|{}`]/g, ' ').trim() };
  } catch {
    return null;
  }
}
