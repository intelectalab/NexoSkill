import { createContext } from 'react';

/** Los sitios que se pueden mostrar dentro de un texto. Son los mismos de `EmbedSites.php`. */
export const siteNames = {
  GENIALLY: 'Genially',
  MAPS: 'Google Maps',
  DRIVE: 'Google Drive',
  PADLET: 'Padlet',
  H5P: 'H5P',
  WOOCLAP: 'Wooclap',
} as const;
export type Site = keyof typeof siteNames;
export const allSites = Object.keys(siteNames) as Site[];

/** Para decir qué falta cuando el enlace es de un sitio conocido, pero no de algo que se pueda mostrar. */
export const hosts: Record<Site, RegExp> = {
  GENIALLY: /genial(ly\.com|\.ly)$/,
  MAPS: /^(maps\.)?google\.|goo\.gl$/,
  DRIVE: /^(drive|docs)\.google\.com$/,
  PADLET: /padlet\.com$/,
  H5P: /h5p\.(org|com)$/,
  WOOCLAP: /wooclap\.com$/,
};

/** Los que NexoSkill permite en esta institución. */
export const SitesContext = createContext<readonly Site[]>(allSites);

/** De lo pegado se toma solo la dirección: un enlace o el código que da el sitio. Nada de ese código se guarda. */
export function addressIn(pasted: string): URL | null {
  const found = /<iframe[^>]*\ssrc=["']([^"']+)["']/i.exec(pasted)?.[1] ?? pasted.trim();
  try {
    const url = new URL(found.replaceAll('&amp;', '&'));
    // Sin puerto ni usuario: «https://padlet.com@otro.sitio» no es Padlet
    return url.protocol === 'https:' && url.port === '' && url.username === '' ? url : null;
  } catch {
    return null;
  }
}

function drive({ hostname, pathname }: URL): string | null {
  if (hostname === 'drive.google.com') {
    const file = /^\/file\/(?:u\/\d+\/)?d\/([\w-]+)/.exec(pathname)?.[1];
    if (file) return `https://drive.google.com/file/d/${file}/preview`;
    const folder = /^\/drive\/(?:u\/\d+\/)?folders\/([\w-]+)/.exec(pathname)?.[1];
    return folder ? `https://drive.google.com/embeddedfolderview?id=${folder}#list` : null;
  }
  const [, kind, id] =
    /^\/(document|spreadsheets|presentation|forms)\/(?:u\/\d+\/)?d\/((?:e\/)?[\w-]+)/.exec(
      pathname,
    ) ?? [];
  if (!kind || !id) return null;
  // «Publicar en la web» da una dirección con /e/, que se abre de otra manera
  const view =
    kind === 'forms'
      ? 'viewform?embedded=true'
      : kind === 'presentation'
        ? 'embed'
        : id.startsWith('e/')
          ? 'pub?embedded=true'
          : 'preview';
  return `https://docs.google.com/${kind}/d/${id}/${view}`;
}

function maps(url: URL): string | null {
  if (url.pathname === '/maps/embed' || url.searchParams.get('output') === 'embed')
    return `https://www.google.com${url.pathname}${url.search}`;
  const place =
    /^\/maps\/(?:place|search)\/([^/@]+)/.exec(url.pathname)?.[1] ??
    /^\/maps\/@(-?[\d.]+,-?[\d.]+)/.exec(url.pathname)?.[1] ??
    url.searchParams.get('q');
  if (!place) return null;
  const words = decodeURIComponent(place.replaceAll('+', ' '));
  return `https://www.google.com/maps?q=${encodeURIComponent(words)}&output=embed`;
}

function padlet(url: URL): string | null {
  if (url.pathname.startsWith('/embed/')) return url.href;
  const id = /^\/[^/]+\/(?:.*-)?([a-z0-9]{8,})\/?$/i.exec(url.pathname)?.[1];
  return id ? `https://padlet.com/embed/${id}` : null;
}

/** De qué sitio es y con qué dirección se muestra. Null: no es de ninguno, o esa página no se puede mostrar. */
export function readSite(pasted: string): { site: Site; url: string } | null {
  const url = addressIn(pasted);
  if (!url) return null;
  const host = url.hostname;
  const of = (site: Site, shown: string | null) =>
    // Un corchete cerraría la marca con que se guarda
    shown === null ? null : { site, url: shown.replaceAll('[', '%5B').replaceAll(']', '%5D') };
  if (['view.genially.com', 'view.genial.ly'].includes(host)) return of('GENIALLY', url.href);
  // «google.com», «google.com.pe», «google.es»: se muestra siempre desde el principal
  if (/^(www\.|maps\.)?google\.(com|[a-z]{2}|com?\.[a-z]{2})$/.test(host))
    return host.startsWith('maps.') || url.pathname.startsWith('/maps')
      ? of('MAPS', maps(url))
      : null;
  if (['drive.google.com', 'docs.google.com'].includes(host)) return of('DRIVE', drive(url));
  if (host === 'padlet.com') return of('PADLET', padlet(url));
  if (['h5p.org', 'www.h5p.org'].includes(host))
    return of('H5P', url.pathname.startsWith('/h5p/embed/') ? url.href : null);
  if (host.endsWith('.h5p.com')) {
    const id = /^\/content\/(\d+)/.exec(url.pathname)?.[1];
    return of('H5P', id ? `https://${host}/content/${id}/embed` : null);
  }
  if (['app.wooclap.com', 'www.wooclap.com', 'wooclap.com'].includes(host))
    return of('WOOCLAP', url.pathname.length > 1 ? url.href : null);
  return null;
}
