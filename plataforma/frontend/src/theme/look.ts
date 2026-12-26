import type { Level } from './palette';

export const FONTS = [
  'Archivo',
  'Baloo 2',
  'Gabarito',
  'Inter',
  'Lato',
  'Lora',
  'Merriweather',
  'Montserrat',
  'Nunito',
  'Open Sans',
  'Poppins',
  'Roboto',
  'Source Sans 3',
  'Work Sans',
] as const;
export type Font = (typeof FONTS)[number];

export const CORNERS = ['SQUARE', 'SOFT', 'ROUND'] as const;
export type Corners = (typeof CORNERS)[number];

export const EDITIONS = ['FORMAL', 'COMPACT', 'SCHOOL'] as const;
export type Edition = (typeof EDITIONS)[number];

/** El forro de los cursos sin portada: uno distinto cada uno, o todos en tonos de la marca. */
export const AREAS = ['VARIED', 'BRAND'] as const;
export type Areas = (typeof AREAS)[number];

/** Lo que una institución cambia del aspecto de su tipo. Null: como viene. */
export interface Look {
  /** El fondo del menú. */
  frame: string | null;
  /** Lo que resalta: el botón de la franja, las señales del menú. */
  accent: string | null;
  font: Font | null;
  corners: Corners | null;
  edition: Edition | null;
  areas?: Areas | null;
}
export const PLAIN_LOOK: Look = {
  frame: null,
  accent: null,
  font: null,
  corners: null,
  edition: null,
  areas: null,
};

/** De qué tipo toma sus tamaños y sus cajas cada aspecto. */
const like: Record<Edition, Level> = { FORMAL: 'HIGHER', COMPACT: 'COMPANY', SCHOOL: 'SCHOOL' };

/** El tipo con cuyo aspecto se dibuja. El jardín tiene el suyo y no se cambia. */
export const drawnAs = (level: Level, look: Look = PLAIN_LOOK): Level =>
  look.edition === null || level === 'KINDER' ? level : like[look.edition];

export const editionOf = (level: Level): Edition =>
  level === 'COMPANY' ? 'COMPACT' : level === 'HIGHER' || level === 'CENTER' ? 'FORMAL' : 'SCHOOL';

/** Con qué letra, bordes y colores viene cada tipo. */
export const usual: Record<
  Level,
  { color: string; frame: string; accent: string; font: Font; corners: Corners }
> = {
  KINDER: {
    color: '#d6246e',
    frame: '#3d1a78',
    accent: '#ffd21f',
    font: 'Baloo 2',
    corners: 'ROUND',
  },
  PRIMARY: {
    color: '#14805e',
    frame: '#12372a',
    accent: '#f2c230',
    font: 'Nunito',
    corners: 'ROUND',
  },
  SCHOOL: {
    color: '#14805e',
    frame: '#12372a',
    accent: '#f2c230',
    font: 'Nunito',
    corners: 'ROUND',
  },
  ACADEMY: {
    color: '#3d46c9',
    frame: '#15183f',
    accent: '#ffb703',
    font: 'Poppins',
    corners: 'ROUND',
  },
  CENTER: {
    color: '#0f766e',
    frame: '#102a43',
    accent: '#ffd166',
    font: 'Work Sans',
    corners: 'SOFT',
  },
  HIGHER: {
    color: '#0b5fb3',
    frame: '#0a2a4d',
    accent: '#5fd0c5',
    font: 'Source Sans 3',
    corners: 'SOFT',
  },
  COMPANY: {
    color: '#c2410c',
    frame: '#1f2937',
    accent: '#ffb35c',
    font: 'Archivo',
    corners: 'SOFT',
  },
};

const radii: Record<Corners, [lg: string, xl: string, xxl: string, button: string]> = {
  SQUARE: ['0.1875rem', '0.1875rem', '0.25rem', '0.1875rem'],
  SOFT: ['0.3125rem', '0.4375rem', '0.5625rem', '0.4375rem'],
  ROUND: ['0.875rem', '1.125rem', '1.625rem', '9999px'],
};

/** Las que no trae ningún tipo se piden recién cuando una institución las elige. */
const extra: Partial<Record<Font, () => Promise<unknown>>> = {
  Gabarito: () => import('@fontsource-variable/gabarito'),
  Inter: () => import('@fontsource-variable/inter'),
  Lato: () =>
    Promise.all([
      import('@fontsource/lato/latin-400.css'),
      import('@fontsource/lato/latin-700.css'),
    ]),
  Lora: () => import('@fontsource-variable/lora'),
  Merriweather: () => import('@fontsource-variable/merriweather'),
  Montserrat: () => import('@fontsource-variable/montserrat'),
  'Open Sans': () => import('@fontsource-variable/open-sans'),
  Roboto: () => import('@fontsource-variable/roboto'),
};
/** Si no llega, se lee con la del equipo. */
export const loadFont = (font: Font | null) => {
  if (font) extra[font]?.().catch(() => undefined);
};

const familyOf = (font: Font) =>
  `'${font === 'Poppins' || font === 'Lato' ? font : `${font} Variable`}', system-ui, sans-serif`;

/** La letra y los bordes elegidos. Lo que no se eligió queda como lo trae su tipo. */
export function shapeVariables({ font, corners }: Look): Record<string, string> {
  const variables: Record<string, string> = {};
  if (font) variables['--font-sans'] = variables['--font-display'] = familyOf(font);
  if (corners) {
    const [lg, xl, xxl, button] = radii[corners];
    Object.assign(variables, {
      '--radius-lg': lg,
      '--radius-xl': xl,
      '--radius-2xl': xxl,
      '--radius-button': button,
    });
  }
  return variables;
}
