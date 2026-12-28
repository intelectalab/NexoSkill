import { request } from '../http';
import {
  type Box,
  fetchLanding,
  type Landing,
  type LandingContent,
  type Post,
  type SiteImage,
} from '../landing/api';
import type { Role } from '../institution/api';
import type { Level } from '../theme/palette';
import type { PhoneSetup } from '../ui/SecondStep';

export type Permission =
  | 'institutions.view'
  | 'institutions.edit'
  | 'support'
  | 'support.all'
  | 'support.setup'
  | 'complaints'
  | 'leads'
  | 'site'
  | 'trials'
  | 'help'
  | 'plans'
  | 'billing'
  | 'team';

/** Una pregunta de «Ayuda». Sin id, todavía no se guardó. */
export interface HelpArticle {
  id: string;
  title: string;
  body: string;
  position: number;
  is_published: boolean;
  roles: Role[];
}

export interface TeamPerson {
  id: string;
  name: string;
  email: string;
  active: boolean;
  /** Ya vinculó su teléfono. */
  secure: boolean;
  invited: boolean;
  role_ids: string[];
}
export interface TeamRole {
  id: string;
  name: string;
  /** El dueño: puede todo y no se cambia. */
  owner: boolean;
  permissions: string[];
}
export interface Team {
  people: TeamPerson[];
  roles: TeamRole[];
  permissions: Record<string, string>;
}

const people = '/platform/team';
const same = (path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown) =>
  request<{ data: Team }>(method, `${people}${path}`, { body }).then(({ data }) => data);
export const team = {
  all: (signal: AbortSignal) =>
    request<{ data: Team }>('GET', people, { signal }).then(({ data }) => data),
  invite: (body: { name: string; email: string; role_ids: string[] }) => same('', 'POST', body),
  inviteAgain: (id: string) => same(`/${id}/invite`, 'POST'),
  update: (id: string, body: { name: string; role_ids: string[]; active: boolean }) =>
    same(`/${id}`, 'PUT', body),
  forgetPhone: (id: string) => same(`/${id}/phone`, 'POST'),
  saveRole: (id: string | null, body: { name: string; permissions: string[] }) =>
    same(id ? `/roles/${id}` : '/roles', id ? 'PUT' : 'POST', body),
  removeRole: (id: string) => same(`/roles/${id}`, 'DELETE'),
  accept: (token: string, password: string) =>
    request<unknown>('POST', `${people}/accept`, { body: { token, password } }),
};

export interface Admin {
  id: string;
  permissions: Permission[];
  name: string;
  email: string;
}

export interface Institution {
  id: string;
  name: string;
  slug: string;
  url: string;
  status: 'ACTIVE' | 'SUSPENDED';
  /** Aparece en la portada. */
  listed: boolean;
  /** Su plan trae marca propia. */
  own_brand: boolean;
  brand_color: string;
  level: Level;
  contact_email: string | null;
  contact_phone: string | null;
  /** El prospecto del que nació. */
  lead_id?: string | null;
}

export interface InstitutionInput {
  name: string;
  slug: string;
  listed: boolean;
  /** Su plan trae marca propia. */
  own_brand: boolean;
  brand_color: string;
  level: Level;
  contact_email: string;
  contact_phone: string;
}

export type PostInput = Omit<Post, 'id' | 'image'>;

export interface InstitutionList {
  data: Institution[];
  meta: { total: number; page: number; pages: number };
}

/** Su dirección como se dicta: sin «https://». */
export const shortUrl = (url: string) => url.replace(/^https?:\/\//, '');

const base = '/platform/institutions';

export const api = {
  session: () =>
    request<{ data: Admin | null }>('GET', '/platform/session').then(({ data }) => data),
  login: (email: string, password: string) =>
    request<{ data: { setup: PhoneSetup | null } }>('POST', '/platform/session', {
      body: { email, password },
    }).then(({ data }) => data.setup),
  confirm: (code: string) =>
    request<{ data: Admin }>('POST', '/platform/session/code', { body: { code } }).then(
      ({ data }) => data,
    ),
  landing: (signal: AbortSignal) => fetchLanding(signal),
  saveLanding: (body: LandingContent) =>
    request<{ data: Landing }>('PUT', '/platform/landing', { body }).then(({ data }) => data),
  saveLandingImage: (box: Box, file: File) => {
    const body = new FormData();
    body.set('image', file);
    return request<{ data: Landing }>('POST', `/platform/landing/images/${box}`, { body }).then(
      ({ data }) => data,
    );
  },
  describeLandingImage: (box: Box, { alt, x, y, author, source_url, license }: SiteImage) =>
    request<{ data: Landing }>('PUT', `/platform/landing/images/${box}`, {
      body: { alt, x, y, author, source_url, license },
    }).then(({ data }) => data),
  resetLandingImage: (box: Box) =>
    request<{ data: Landing }>('DELETE', `/platform/landing/images/${box}`).then(
      ({ data }) => data,
    ),
  help: (signal: AbortSignal) =>
    request<{ data: HelpArticle[] }>('GET', '/platform/help', { signal }).then(({ data }) => data),
  saveHelp: ({ id, ...body }: HelpArticle) =>
    request<{ data: HelpArticle[] }>(id ? 'PUT' : 'POST', `/platform/help${id ? `/${id}` : ''}`, {
      body,
    }).then(({ data }) => data),
  removeHelp: (id: string) =>
    request<{ data: HelpArticle[] }>('DELETE', `/platform/help/${id}`).then(({ data }) => data),
  posts: (signal: AbortSignal) =>
    request<{ data: Post[] }>('GET', '/platform/posts', { signal }).then(({ data }) => data),
  savePost: (id: string | null, body: PostInput) =>
    request<{ data: Post[]; id: string }>(
      id ? 'PUT' : 'POST',
      `/platform/posts${id ? `/${id}` : ''}`,
      { body },
    ),
  savePostImage: (id: string, file: File | null) => {
    const path = `/platform/posts/${id}/image`;
    if (!file) return request<{ data: Post[] }>('DELETE', path).then(({ data }) => data);
    const body = new FormData();
    body.set('image', file);
    return request<{ data: Post[] }>('POST', path, { body }).then(({ data }) => data);
  },
  removePost: (id: string) =>
    request<{ data: Post[] }>('DELETE', `/platform/posts/${id}`).then(({ data }) => data),
  logout: () => request<undefined>('DELETE', '/platform/session'),
  institutions: (q: string, page: number, signal: AbortSignal) =>
    request<InstitutionList>(
      'GET',
      `${base}?${new URLSearchParams({ q, page: String(page) }).toString()}`,
      { signal },
    ),
  create: (input: InstitutionInput) => request('POST', base, { body: input }),
  update: (id: string, input: InstitutionInput) => request('PUT', `${base}/${id}`, { body: input }),
  inviteAdministrator: (
    id: string,
    person: { first_name: string; last_name: string; email: string },
  ) => request<undefined>('POST', `${base}/${id}/administrators`, { body: person }),
  forgetPhone: (id: string, email: string) =>
    request<undefined>('POST', `${base}/${id}/administrators/phone`, { body: { email } }),
  changeStatus: (id: string, action: 'suspend' | 'reactivate', reason: string) =>
    request('POST', `${base}/${id}/${action}`, { body: { reason } }),
};
