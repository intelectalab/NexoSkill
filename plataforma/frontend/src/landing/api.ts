import type { Tariff } from '../ai/api';
import { request } from '../http';
import type { Level } from '../theme/palette';
import { utm } from '../utm';

export interface Door {
  name: string;
  url: string;
  level: Level;
  brand_color: string;
  logo: string | null;
}

/** Una pregunta con su respuesta, o quién opina y qué dice. */
export interface Entry {
  title: string;
  text: string | null;
}

export interface Plan extends Entry {
  /** Como se lee, por ejemplo «S/ 290 al mes». */
  price: string;
  yearly: string | null;
  featured: boolean;
}

export type Section =
  | 'tour'
  | 'steps'
  | 'course'
  | 'solutions'
  | 'try'
  | 'plans'
  | 'credits'
  | 'posts'
  | 'questions'
  | 'closing';
/** Lo que todavía no funciona: el sitio no lo menciona hasta que el equipo lo activa. */
export type Pending =
  | 'scorm'
  | 'moodle'
  | 'domain'
  | 'account'
  | 'topics'
  | 'levels'
  | 'export'
  | 'invoices'
  | 'ai'
  | 'playtime'
  | 'proctor'
  | 'trial'
  | 'teachers';
/** Las imágenes que se cambian desde la administración. */
/** Las páginas que pueden llevar su propia imagen al compartirse. Igual que SiteImage::SHARED en el servidor. */
export const SHARED_PAGES = [
  'soluciones',
  'como-funciona',
  'plataforma',
  'videos',
  'actividades',
  'precios',
  'blog',
  'marca',
  'contacto',
  'solicitar-demo',
  'prueba',
  'docentes',
] as const;
export type SharedPage = (typeof SHARED_PAGES)[number];
export type Box = 'tour' | SolutionKind | 'about' | 'share' | `share-${SharedPage}`;
export type SolutionKind = 'company' | 'higher' | 'academy' | 'center' | 'school' | 'kinder';

/** Lo que escribe el equipo de NexoSkill. */
export interface LandingContent {
  title: string;
  /** «{tipos}» se cambia por cuántos tipos de actividad hay. */
  subtitle: string | null;
  first_button: string;
  second_button: string;
  notice: string | null;
  video_url: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  whatsapp: string | null;
  plans: Plan[];
  questions: Entry[];
  /** Las de la página de precios. */
  plan_questions: Entry[];
  quotes: Entry[];
  /** Sin texto, la página no se ofrece. */
  terms: string | null;
  privacy: string | null;
  /** Se puede pedir una demostración. */
  form: boolean;
  hidden: Section[];
  ready: Pending[];
}

/** Con qué permiso se usa una foto. */
export type License = 'OWN' | 'BOUGHT' | 'AI' | 'PD' | 'CC0' | 'CCBY' | 'CCBYSA';
export interface SiteImage {
  url: string;
  alt: string;
  /** Qué parte se ve, de 0 a 100. */
  x: number;
  y: number;
  /** De quién es y de dónde salió. */
  author: string;
  source_url: string;
  license: License | '';
}

export interface PostCard {
  id: string;
  slug: string;
  title: string;
  summary: string;
  category: string;
  image: string | null;
  /** Null: borrador. */
  published_at: string | null;
}
export interface Post extends PostCard {
  body: string;
}

export interface Landing extends LandingContent {
  /** Los publicados en Planes. Mientras haya alguno, reemplazan a los escritos a mano. */
  offered: Plan[];
  /** Lo que cuesta crear con IA. Null: no se ofrece. */
  credits: {
    packs: { credits: number; price: number; valid_months: number }[];
    tariffs: Tariff;
  } | null;
  images: Partial<Record<Box, SiteImage>>;
  /** Cuántos tipos de actividad hay. */
  kinds: number;
  institutions: Door[];
  /** Los últimos del blog. */
  posts: PostCard[];
}

export const fetchLanding = (signal?: AbortSignal) =>
  request<{ data: Landing }>('GET', '/landing', signal ? { signal } : {}).then(({ data }) => data);

export const fetchPosts = (signal: AbortSignal) =>
  request<{ data: PostCard[] }>('GET', '/landing/posts', { signal }).then(({ data }) => data);
export const fetchPost = (slug: string, signal: AbortSignal) =>
  request<{ data: Post }>('GET', `/landing/posts/${encodeURIComponent(slug)}`, { signal }).then(
    ({ data }) => data,
  );

/** En producción la página ya trae sus datos: no hace falta pedirlos. */
export function dataInPage(): Landing | null {
  const text = document.getElementById('site-data')?.textContent;
  return text ? (JSON.parse(text) as Landing) : null;
}

export const findCertificate = (code: string) =>
  request<{ data: { url: string } }>('GET', `/landing/certificates/${code}`).then(
    ({ data }) => data.url,
  );

/** La portada con los planes que se muestran de verdad. */
export const withPlans = (landing: Landing): Landing =>
  landing.offered.length > 0 ? { ...landing, plans: landing.offered } : landing;

/** Con qué pide su cuenta un docente o empieza su prueba una institución. */
export interface SignupInput {
  kind: 'TEACHER' | 'INSTITUTION';
  first_name: string;
  last_name: string;
  email: string;
  level: Level | '';
  teaches: string;
  name: string;
  slug: string;
  accept: boolean;
}
/** Un pedido confirmado desde el correo, que espera su contraseña. */
export interface PendingAccount {
  kind: SignupInput['kind'];
  first_name: string;
  institution: string | null;
  slug: string | null;
  min_password: number;
}
export const signup = {
  /** Con el anuncio por el que llegó: así se sabe qué instituciones trajo cada campaña. */
  ask: (body: SignupInput) =>
    request<undefined>('POST', '/landing/signup', { body: { ...body, utm: utm() } }),
  check: (link: string) =>
    request<{ data: PendingAccount }>('POST', '/landing/signup/check', { body: { link } }).then(
      ({ data }) => data,
    ),
  confirm: (body: { link: string; password: string; slug?: string }) =>
    request<{ data: { url: string } }>('POST', '/landing/signup/confirm', { body }).then(
      ({ data }) => data,
    ),
};
