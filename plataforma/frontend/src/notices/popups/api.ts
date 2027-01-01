import { request } from '../../http';

export type Kind = 'IMAGE' | 'IMAGE_TEXT' | 'VIDEO';
export type Position =
  | 'CENTER'
  | 'TOP_LEFT'
  | 'TOP_RIGHT'
  | 'BOTTOM_LEFT'
  | 'BOTTOM_RIGHT'
  | 'TOP_CENTER'
  | 'BOTTOM_CENTER'
  | 'MIDDLE_LEFT'
  | 'MIDDLE_RIGHT'
  | 'BAR_TOP'
  | 'BAR_BOTTOM';
/** Dónde puede salir. */
export type Page = 'WEB' | 'LOGIN' | 'HOME' | 'COURSES' | 'COURSE' | 'CATALOG';

/** Lo que recibe quien lo ve: nunca dice a quién iba dirigido. */
export interface Popup {
  id: string;
  title: string;
  kind: Kind;
  body: string | null;
  image: string | null;
  /** Qué se ve en la imagen. */
  image_alt: string | null;
  image_to: string | null;
  video: string | null;
  goes_to: string | null;
  goes_text: string | null;
  new_tab: boolean;
  position: Position;
  size: 'SMALL' | 'MEDIUM' | 'LARGE';
  style: 'LIGHT' | 'DARK' | 'BRAND';
  /** Oscurece lo de atrás: hay que cerrarlo para seguir. */
  backdrop: boolean;
  /** Con otro en el mismo sitio: a la vez, o cuando se cierre. */
  queue: 'TOGETHER' | 'AFTER';
  trigger: 'LOAD' | 'SCROLL' | 'LEAVE';
  /** Segundos, o tanto por ciento de la página. */
  trigger_at: number;
  frequency: 'ALWAYS' | 'SESSION' | 'DAYS' | 'ONCE';
  every_days: number | null;
  until: string | null;
  /** Vacío: en todas. */
  pages: Page[];
  /** Solo dentro de este curso. */
  course_id?: string | null;
}
/** Lo que se guarda. */
export interface PopupInput extends Omit<Popup, 'id'> {
  from: string | null;
  priority: number;
  audience: 'ALL' | 'SIGNED' | 'VISITORS';
  category_id: string | null;
  interest: string | null;
  target_course_id: string | null;
  target_in: boolean | null;
}
export interface OfficePopup extends PopupInput {
  id: string;
  state: 'ON' | 'OFF' | 'WAITS' | 'ENDED';
}
export interface PopupOptions {
  courses: { id: string; title: string }[];
  categories: { id: string; name: string }[];
  /** El dato propio que dice qué le interesa a cada quien. */
  interest: { name: string; choices: string[] } | null;
}
export interface PopupList {
  data: OfficePopup[];
  total?: number;
  /** Cuántos a la vez. 0: sin límite. */
  most: number;
  options: PopupOptions;
}
export interface Shown {
  data: Popup[];
  most: number;
}

/** De dónde salen las imágenes de los que se ven sin haber ingresado. */
export const OUTSIDE_FILES = '/api/v1/web/popups/files/';

export const popups = {
  list: (signal: AbortSignal) => request<PopupList>('GET', '/popups', { signal }),
  save: (id: string | null, body: PopupInput) =>
    request<PopupList>(id ? 'PUT' : 'POST', `/popups${id ? `/${id}` : ''}`, { body }),
  turn: (id: string, on: boolean) =>
    request<PopupList>('PUT', `/popups/${id}/on`, { body: { on } }),
  limit: (most: number) => request<PopupList>('PUT', '/popups/most', { body: { most } }),
  remove: (id: string) => request<PopupList>('DELETE', `/popups/${id}`),
  shown: (signed: boolean, signal: AbortSignal) =>
    request<Shown>('GET', signed ? '/popups/mine' : '/web/popups', { signal }),
};
