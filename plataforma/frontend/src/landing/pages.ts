import type { Landing, Section, SolutionKind } from './api';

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
  signIn: '/ingresar',
  demo: '/solicitar-demo',
  book: '/libro-de-reclamaciones',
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

/** Las que por ahora son una parte de la portada: su dirección la abre en ese lugar. */
const parts: Partial<Record<PageKey, Section>> = {
  solutions: 'solutions',
  how: 'steps',
  platform: 'course',
  videos: 'tour',
  activities: 'try',
  plans: 'plans',
};
export const sectionAt = (path: string): Section | null => {
  const key = (Object.keys(parts) as PageKey[]).find(
    (k) => path === pages[k] || (k === 'solutions' && path.startsWith(`${pages.solutions}/`)),
  );
  return (key && parts[key]) ?? null;
};

/** Una parte se ve si no la ocultaron y si tiene algo que mostrar. */
export const shows = (landing: Landing, section: Section) =>
  !landing.hidden.includes(section) &&
  (section !== 'plans' || landing.plans.length > 0) &&
  (section !== 'posts' || landing.posts.length > 0);

/** No se ofrece un enlace que no lleva a ninguna parte. */
export const opens = (landing: Landing, page: PageKey) => {
  const part = parts[page];
  if (part) return shows(landing, part);
  return page !== 'demo' || landing.form;
};
