import { request } from '../http';
import type { Level } from '../theme/palette';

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
  'tour' | 'steps' | 'course' | 'solutions' | 'try' | 'plans' | 'posts' | 'questions' | 'closing';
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
export type Box = 'tour' | SolutionKind | 'about' | 'share';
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

export interface SiteImage {
  url: string;
  alt: string;
  /** Qué parte se ve, de 0 a 100. */
  x: number;
  y: number;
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
  ask: (body: SignupInput) => request<undefined>('POST', '/landing/signup', { body }),
  check: (link: string) =>
    request<{ data: PendingAccount }>('POST', '/landing/signup/check', { body: { link } }).then(
      ({ data }) => data,
    ),
  confirm: (body: { link: string; password: string; slug?: string }) =>
    request<{ data: { url: string } }>('POST', '/landing/signup/confirm', { body }).then(
      ({ data }) => data,
    ),
};
