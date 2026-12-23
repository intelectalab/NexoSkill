import { request } from '../http';
import type { Level } from '../theme/palette';

export interface Door {
  name: string;
  url: string;
  level: Level;
  brand_color: string;
  logo: string | null;
}

export interface Feature {
  title: string;
  text: string | null;
}

export interface Plan extends Feature {
  price: string;
}

/** Lo que escribe el administrador general. */
export interface LandingContent {
  title: string;
  subtitle: string | null;
  notice: string | null;
  features_title: string | null;
  features: Feature[];
  contact_email: string | null;
  contact_phone: string | null;
  plans: Plan[];
  /** Preguntas con su respuesta. */
  questions: Feature[];
  /** Quién lo dice y qué dice. */
  quotes: Feature[];
  /** Se puede escribir desde la portada. */
  form: boolean;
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
  image: string | null;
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
