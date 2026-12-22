/** Qué se abre según la dirección: el equipo de NexoSkill, una institución o la pantalla de estado. */
export type Place = 'platform' | 'institution' | 'status';

/**
 * Una institución abre en colegio.dominio y también en dominio/colegio.
 * En el segundo caso, `base` es «/colegio» y va delante de todas sus direcciones.
 */
export function placeFor(
  host: string,
  path: string,
  domain: string,
): { place: Place; base: string } {
  if (host === domain) {
    const slug = /^\/([a-z0-9-]{3,63})(?:\/|$)/.exec(path)?.[1];
    if (slug === undefined) return { place: 'status', base: '' };
    return { place: slug === 'admin' ? 'platform' : 'institution', base: `/${slug}` };
  }
  if (host === `admin.${domain}`) return { place: 'platform', base: '' };
  return { place: host.endsWith(`.${domain}`) ? 'institution' : 'status', base: '' };
}
