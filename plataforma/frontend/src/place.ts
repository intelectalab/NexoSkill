/** Qué se abre según la dirección: el equipo de NexoSkill, una institución o la pantalla de estado. */
export type Place = 'platform' | 'institution' | 'status';

export function placeFor(host: string, domain: string): Place {
  if (host === `admin.${domain}`) return 'platform';
  return host.endsWith(`.${domain}`) ? 'institution' : 'status';
}
