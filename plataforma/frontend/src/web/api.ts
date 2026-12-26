import { request } from '../http';
import type { PlanOffer, WebBundle, WebCourse } from '../sales/api';

export type Kind =
  | 'HERO'
  | 'COURSES'
  | 'WHY'
  | 'TEACHERS'
  | 'REVIEWS'
  | 'FAQ'
  | 'GALLERY'
  | 'CAMPUSES'
  | 'CONTACT'
  | 'TEXT';
/** A dónde lleva el botón de una sección. */
export type Goes = 'COURSES' | 'CONTACT' | 'WHATSAPP' | 'ENTER';

/** Un docente, una opinión, una pregunta o una foto. */
export interface Item {
  title: string | null;
  detail: string | null;
  text: string | null;
  image: string | null;
  /** Su autor dio permiso para publicar su opinión. */
  allowed: boolean;
}
export interface Section {
  id: string;
  kind: Kind;
  on: boolean;
  /** Tiene su enlace en el menú. */
  menu: boolean;
  /** De los cursos: todos, o solo los destacados. */
  all: boolean;
  title: string | null;
  text: string | null;
  image: string | null;
  button: string | null;
  to: Goes;
  items: Item[];
}
export const NETWORKS = ['facebook', 'instagram', 'tiktok', 'youtube', 'linkedin'] as const;
export type Network = (typeof NETWORKS)[number];
export type Page = {
  sections: Section[];
  foot: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  whatsapp: string | null;
  seo_title: string | null;
  seo_text: string | null;
  seo_image: string | null;
  terms: string | null;
  privacy: string | null;
} & Record<Network, string | null>;

/** Lo que la página no guarda, porque sale de la institución: sus cursos y sus sedes. */
export interface Stock {
  /** Sin ventas no hay cursos que mostrar ni Prospectos donde llegue una consulta. */
  sells: boolean;
  courses: WebCourse[];
  bundles: WebBundle[];
  plans: PlanOffer[];
  campuses: { name: string; address: string | null }[];
}
export interface State {
  open: boolean;
  published_at: string | null;
  /** El borrador tiene algo que todavía no se publicó. */
  changed: boolean;
}
export interface Setup extends Stock, State {
  draft: Page;
  own_brand: boolean;
}
export interface Version {
  id: string;
  number: number;
  at: string;
  author: string | null;
}

type Data<T> = { data: T };
const data = <T>(answer: Data<T>) => answer.data;
const at = '/institution/web';

export const web = {
  /** Lo publicado. La abre cualquiera. */
  visit: (signal: AbortSignal) =>
    request<Data<Stock & { page: Page }>>('GET', '/web', { signal }).then(data),
  setup: (signal: AbortSignal) => request<Data<Setup>>('GET', at, { signal }).then(data),
  save: (change: Partial<Page>) => request<Data<State>>('PUT', at, { body: change }).then(data),
  publish: () => request<Data<State>>('POST', `${at}/publish`).then(data),
  turn: (open: boolean) => request<Data<State>>('PUT', `${at}/open`, { body: { open } }).then(data),
  versions: (signal: AbortSignal) =>
    request<Data<Version[]>>('GET', `${at}/versions`, { signal }).then(data),
  bringBack: (id: string) => request<Data<Setup>>('POST', `${at}/versions/${id}`).then(data),
};
