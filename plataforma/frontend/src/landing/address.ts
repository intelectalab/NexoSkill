import { landingUrl, mainDomain, placeFor } from '../place';

/** Lo que alguien copió o recuerda de su dirección: «colegio-uno», «dominio/colegio-uno» o «colegio-uno.dominio». */
export function addressFor(typed: string): string | null {
  const parts = typed
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/[?#].*$/, '')
    .split('/')
    .filter(Boolean);
  const [host = ''] = (parts[0] ?? '').split(':');
  const suffix = `.${mainDomain()}`;
  const slug = host.endsWith(suffix)
    ? host.slice(0, -suffix.length)
    : host === mainDomain()
      ? parts[1]
      : parts.length === 1
        ? host
        : undefined;
  return slug !== undefined &&
    /^[a-z0-9-]{3,63}$/.test(slug) &&
    placeFor(mainDomain(), `/${slug}`, mainDomain()).place === 'institution'
    ? `${landingUrl()}${slug}`
    : null;
}
