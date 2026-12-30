import { request } from '../http';
import type { Level } from '../theme/palette';
import type { FullStyle } from '../theme/presets';
import type { Site } from '../ui/text/sites';

export interface InstitutionStyle extends FullStyle {
  id: string;
  name: string;
  level: Level;
  /** Su plan trae marca propia: sin ella, el estilo se guarda pero no se ve. */
  own_brand: boolean;
  classic_look?: boolean;
  /** De qué sitios puede mostrar algo en sus textos. */
  embed_sites?: Site[];
}
export interface SavedStyle extends FullStyle {
  id: string;
  name: string;
  /** Lo ven todas las instituciones en «Logo y colores». */
  shared?: boolean;
}
const data = <T>({ data }: { data: T }) => data;
const of = (id: string) => `/platform/institutions/${id}/style`;

export const stylesApi = {
  of: (id: string, signal?: AbortSignal) =>
    request<{ data: InstitutionStyle }>('GET', of(id), signal && { signal }).then(data),
  put: (id: string, { brand_color, style, look }: FullStyle) =>
    request<{ data: InstitutionStyle }>('PUT', of(id), {
      body: { brand_color, style, look },
    }).then(data),
  embed: (id: string, sites: Site[]) =>
    request<{ data: InstitutionStyle }>('PUT', `/platform/institutions/${id}/embed-sites`, {
      body: { sites },
    }).then(data),
  saved: (signal: AbortSignal) =>
    request<{ data: SavedStyle[] }>('GET', '/platform/styles', { signal }).then(data),
  save: (name: string, { brand_color, style, look }: FullStyle) =>
    request<{ data: SavedStyle[] }>('POST', '/platform/styles', {
      body: { name, brand_color, style, look },
    }).then(data),
  share: (id: string, shared: boolean) =>
    request<{ data: SavedStyle[] }>('PUT', `/platform/styles/${id}/shared`, {
      body: { shared },
    }).then(data),
  remove: (id: string) =>
    request<{ data: SavedStyle[] }>('DELETE', `/platform/styles/${id}`).then(data),
};

export const stylesTexts = {
  open: 'Estilo',
  back: 'Instituciones',
  title: (name: string) => `Estilo de ${name}`,
  detail:
    'Sus colores, su letra y su forma, en todas sus pantallas y en su ingreso. Mira cómo queda antes de guardar.',
  noBrand:
    'Su plan no trae marca propia: puedes guardar el estilo, pero se verá recién cuando la actives en «Editar».',
  mine: 'Tus estilos guardados',
  none: 'Todavía no guardas ninguno. Arma un estilo y guárdalo con un nombre para usarlo en otras instituciones.',
  name: 'Nombre del estilo',
  keep: 'Guardar este estilo',
  kept: (name: string) => `«${name}» quedó en tus estilos.`,
  share: 'Para todas',
  shareOf: (name: string) => `«${name}» para todas las instituciones`,
  remove: (name: string) => `Quitar «${name}»`,
  removeDetail: 'Las instituciones que ya lo usan no cambian.',
  removeAction: 'Quitar',
  copy: 'Copiar de otra institución',
  search: 'Busca la institución',
  copied: (name: string) => `Copiado de ${name}. Falta guardar.`,
  nobody: 'No hay otra con ese nombre.',
};
