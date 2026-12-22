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

/** Lo que escribe el administrador general. */
export interface LandingContent {
  title: string;
  subtitle: string | null;
  notice: string | null;
  color: string;
  features_title: string | null;
  features: Feature[];
  contact_email: string | null;
  contact_phone: string | null;
}

export interface Landing extends LandingContent {
  image: string | null;
  institutions: Door[];
}

export const fetchLanding = (signal?: AbortSignal) =>
  request<{ data: Landing }>('GET', '/landing', signal ? { signal } : {}).then(({ data }) => data);
