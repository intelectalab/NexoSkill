/** Qué se abre según la dirección: el sitio de ventas, el equipo de NexoSkill, una institución, la pantalla de estado o el Libro de Reclamaciones de NexoSkill. */
export type Place = 'landing' | 'platform' | 'institution' | 'status' | 'book';

/** Las páginas del sitio de ventas. Ninguna institución puede llamarse así: están reservadas. */
const SITE = [
  'soluciones',
  'como-funciona',
  'plataforma',
  'videos',
  'actividades',
  'precios',
  'blog',
  'nosotros',
  'marca',
  'contacto',
  'ayuda',
  'ingresar',
  'recuperar-acceso',
  'solicitar-demo',
  'terminos',
  'privacidad',
  'comprobar-certificado',
  'prueba',
  'docentes',
];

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
    if (slug === undefined) return { place: 'landing', base: '' };
    // Ninguna institución puede llamarse así: están reservados
    if (slug === 'estado') return { place: 'status', base: '' };
    if (SITE.includes(slug)) return { place: 'landing', base: '' };
    if (slug === 'libro-de-reclamaciones') return { place: 'book', base: '' };
    return { place: slug === 'admin' ? 'platform' : 'institution', base: `/${slug}` };
  }
  if (host === `admin.${domain}`) return { place: 'platform', base: '' };
  return { place: host.endsWith(`.${domain}`) ? 'institution' : 'status', base: '' };
}

export const mainDomain = (): string => import.meta.env.VITE_APP_DOMAIN ?? 'nexoskill.localhost';

/** La portada, desde cualquier institución y también desde un subdominio. */
export const landingUrl = () =>
  `${location.protocol}//${mainDomain()}${location.port === '' ? '' : `:${location.port}`}/`;
