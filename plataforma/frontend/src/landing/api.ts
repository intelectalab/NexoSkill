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
export type Pending = 'scorm' | 'moodle' | 'domain' | 'account' | 'topics' | 'levels' | 'export';
/** Las imágenes que se cambian desde la administración. */
export type Box = 'tour' | SolutionKind;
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
  quotes: Entry[];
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
