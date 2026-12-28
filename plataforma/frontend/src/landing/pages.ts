import type { Landing, Section, SolutionKind } from './api';
import data from './pages.json';

export const SOLUTIONS: SolutionKind[] = [
  'company',
  'higher',
  'academy',
  'center',
  'school',
  'kinder',
];

/** Las direcciones del sitio de ventas. Ninguna institución puede llamarse así: están reservadas. */
export const pages = {
  home: '/',
  solutions: '/soluciones',
  how: '/como-funciona',
  platform: '/plataforma',
  videos: '/videos',
  activities: '/actividades',
  plans: '/precios',
  blog: '/blog',
  about: '/nosotros',
  brand: '/marca',
  contact: '/contacto',
  help: '/ayuda',
  signIn: '/ingresar',
  recover: '/recuperar-acceso',
  demo: '/solicitar-demo',
  trial: '/prueba',
  teachers: '/docentes',
  join: '/crear-cuenta',
  terms: '/terminos',
  privacy: '/privacidad',
  book: '/libro-de-reclamaciones',
  certificate: '/comprobar-certificado',
  status: '/estado',
} as const;
export type PageKey = keyof typeof pages;

const solutionPaths: Record<SolutionKind, string> = {
  company: 'empresas',
  higher: 'universidades',
  academy: 'academias',
  center: 'centros-de-capacitacion',
  school: 'colegios',
  kinder: 'jardines',
};
export const solutionPath = (kind: SolutionKind) => `${pages.solutions}/${solutionPaths[kind]}`;
export const solutionAt = (path: string) =>
  SOLUTIONS.find((kind) => solutionPath(kind) === path) ?? null;
export const pageAt = (path: string) =>
  (Object.keys(pages) as PageKey[]).find((key) => pages[key] === path) ?? null;

/** El título y la descripción de una página. El servidor usa los mismos antes de que cargue la interfaz. */
export function headOf(path: string, landing: Landing): { title: string; description: string } {
  const found = (data as Partial<Record<string, { title: string; description: string }>>)[path];
  const fill = (text: string) => text.replaceAll('{tipos}', String(landing.kinds));
  return { title: fill(found?.title ?? ''), description: fill(found?.description ?? '') };
}

/** Una parte de la portada se ve si no la ocultaron y si tiene algo que mostrar. */
export const shows = (landing: Landing, section: Section) =>
  !landing.hidden.includes(section) &&
  (section !== 'plans' || landing.plans.length > 0) &&
  (section !== 'credits' || (landing.credits !== null && landing.credits.packs.length > 0)) &&
  (section !== 'posts' || landing.posts.length > 0);

/** No se ofrece una página que no tiene qué mostrar. El servidor usa la misma regla: SitePages::isOpen. */
export function opens(landing: Landing, page: PageKey): boolean {
  switch (page) {
    case 'plans':
      return shows(landing, 'plans');
    case 'demo':
      return landing.form;
    case 'trial':
    case 'teachers':
      return landing.form && landing.ready.includes(page);
    case 'contact':
      return Boolean(
        landing.form || landing.contact_email || landing.contact_phone || landing.whatsapp,
      );
    case 'terms':
    case 'privacy':
      return Boolean(landing[page]);
    default:
      return true;
  }
}
