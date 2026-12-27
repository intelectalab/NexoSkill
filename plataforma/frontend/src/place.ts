/** Qué se abre según la dirección: el sitio de ventas, el equipo de NexoSkill, una institución o, si la dirección no es nuestra, la pantalla de estado. */
export type Place = 'landing' | 'platform' | 'institution' | 'question' | 'status';

/** Una pregunta suelta, dentro del marco de un Moodle. La misma dirección está en docker/prod/Caddyfile. */
export const QUESTION_PATH = '/pregunta-de-moodle';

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
  'crear-cuenta',
  'estado',
  'libro-de-reclamaciones',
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
    if (SITE.includes(slug)) return { place: 'landing', base: '' };
    return {
      place:
        slug === 'admin'
          ? 'platform'
          : path === `/${slug}${QUESTION_PATH}`
            ? 'question'
            : 'institution',
      base: `/${slug}`,
    };
  }
  if (host === `admin.${domain}`) return { place: 'platform', base: '' };
  if (!host.endsWith(`.${domain}`)) return { place: 'status', base: '' };
  return { place: path === QUESTION_PATH ? 'question' : 'institution', base: '' };
}

export const mainDomain = (): string => import.meta.env.VITE_APP_DOMAIN ?? 'nexoskill.localhost';

/** La portada, desde cualquier institución y también desde un subdominio. */
export const landingUrl = () =>
  `${location.protocol}//${mainDomain()}${location.port === '' ? '' : `:${location.port}`}/`;
