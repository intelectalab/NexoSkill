import { request } from '../http';
import type { FullStyle } from '../theme/presets';
import type { WebBundle, WebCourse, WebPlan } from '../sales/api';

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
  | 'TEXT'
  | 'VIDEO'
  | 'PLANS'
  | 'STATS'
  | 'LOGOS'
  | 'EVENTS'
  | 'MAP'
  | 'ASK';
/** El fondo de una sección. AUTO: una clara y otra gris. OWN: el de `color`. */
export type Tone = 'AUTO' | 'PLAIN' | 'SOFT' | 'TINT' | 'BRAND' | 'ACCENT' | 'DARK' | 'OWN';
export type Size = 'S' | 'M' | 'L';
/** A dónde lleva el botón de una sección. */
export type Goes = 'COURSES' | 'CONTACT' | 'WHATSAPP' | 'ENTER';

/** Lo que la tarjeta de un curso puede contar. */
export type Shown =
  | 'IMAGE'
  | 'CATEGORY'
  | 'LEVEL'
  | 'MODULES'
  | 'HOURS'
  | 'MODE'
  | 'START'
  | 'ACCESS'
  | 'GOALS'
  | 'SUMMARY'
  | 'CONTENT'
  | 'CERTIFICATE'
  | 'TEACHER'
  | 'FREE'
  | 'PRICE'
  | 'SEATS';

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
  /** De los cursos: qué se cuenta en cada tarjeta. */
  show: Shown[];
  title: string | null;
  text: string | null;
  image: string | null;
  button: string | null;
  to: Goes;
  items: Item[];
  /** Su forma: cada una tiene las suyas (sections.ts). */
  look: string;
  tone: Tone;
  /** Solo de esta sección: no cambia con la marca. */
  color?: string | null;
  size: Size;
  align: 'LEFT' | 'CENTER';
  /** La dirección de un video. */
  link: string | null;
}
export const NETWORKS = ['facebook', 'instagram', 'tiktok', 'youtube', 'linkedin'] as const;
export type Network = (typeof NETWORKS)[number];
export type Page = {
  sections: Section[];
  /** El aviso de arriba y a dónde lleva. */
  notice: string | null;
  notice_to: Goes | null;
  /** El botón de WhatsApp que acompaña al bajar. */
  float: boolean;
  /** Las secciones aparecen con suavidad al bajar. */
  motion: boolean;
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
  /** Sin ventas no hay precios ni Prospectos donde llegue una consulta. */
  sells: boolean;
  courses: WebCourse[];
  bundles: WebBundle[];
  plans: WebPlan[];
  campuses: { name: string; address: string | null }[];
  /** El dato que dice qué le interesa a quien escribe. */
  asks?: { name: string; choices: string[] } | null;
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
/** Lo que se guardó con un nombre para volver a usarlo. */
export type Design = { id: string; name: string } & (
  | { kind: 'PAGE'; body: { sections: Section[] } }
  | { kind: 'SECTION'; body: { section: Section } }
  | { kind: 'STYLE'; body: FullStyle }
);
export type NewDesign = Design extends infer D ? (D extends Design ? Omit<D, 'id'> : never) : never;
/** Los que guardó la institución, y los estilos que NexoSkill dejó para todas. */
export interface Designs {
  data: Design[];
  shared: ({ id: string; name: string } & FullStyle)[];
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
  /** Se leen también con la página apagada. */
  legal: (signal: AbortSignal) =>
    request<Data<Pick<Page, 'terms' | 'privacy'>>>('GET', '/web/legal', { signal }).then(data),
  setup: (signal: AbortSignal) => request<Data<Setup>>('GET', at, { signal }).then(data),
  save: (change: Partial<Page>) => request<Data<State>>('PUT', at, { body: change }).then(data),
  publish: () => request<Data<State>>('POST', `${at}/publish`).then(data),
  turn: (open: boolean) => request<Data<State>>('PUT', `${at}/open`, { body: { open } }).then(data),
  designs: (signal: AbortSignal) => request<Designs>('GET', `${at}/designs`, { signal }),
  keep: (design: NewDesign) => request<Designs>('POST', `${at}/designs`, { body: design }),
  drop: (id: string) => request<Designs>('DELETE', `${at}/designs/${id}`),
  versions: (signal: AbortSignal) =>
    request<Data<Version[]>>('GET', `${at}/versions`, { signal }).then(data),
  bringBack: (id: string) => request<Data<Setup>>('POST', `${at}/versions/${id}`).then(data),
};
