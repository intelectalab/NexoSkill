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

export const CORNERS = ['SQUARE', 'SOFT', 'MEDIUM', 'ROUND'] as const;
export type Corners = (typeof CORNERS)[number];

/** Para quién se dibuja. El del jardín no se elige: viene con su propia pantalla. */
export const EDITIONS = ['PRIMARY', 'SCHOOL', 'FORMAL', 'ACADEMY', 'CENTER', 'COMPACT'] as const;
export type Edition = (typeof EDITIONS)[number];

/** El forro de los cursos sin portada: uno distinto cada uno, o todos en tonos de la marca. */
export const AREAS = ['VARIED', 'BRAND'] as const;
export type Areas = (typeof AREAS)[number];

/** El tamaño de la letra y el aire entre las cosas. Lo normal no se guarda: es no elegir. */
export const SIZES = ['NORMAL', 'LARGE', 'LARGER'] as const;
export const SPACES = ['COMPACT', 'NORMAL', 'WIDE'] as const;
/** Cómo se dibujan las cajas: con una línea, con sombra, levantadas o lisas. */
export const BOXES = ['LINE', 'SHADOW', 'RAISED', 'PLAIN'] as const;
/** Dónde va el dibujo o la foto del ingreso, y de qué tamaño su logo. */
export const DOORS = ['LEFT', 'RIGHT', 'TOP', 'NONE'] as const;
export const DOOR_LOGOS = ['SMALL', 'NORMAL', 'LARGE'] as const;

/** Los colores que, si no se eligen, salen solos del principal y del menú. */
export const OWN_COLORS = ['page', 'box', 'ink', 'line', 'bar'] as const;
export type OwnColor = (typeof OWN_COLORS)[number];

/** Lo que una institución cambia del aspecto de su tipo. Null: como viene. */
export interface Look extends Partial<Record<OwnColor | 'door_color', string | null>> {
  /** El fondo del menú. */
  frame: string | null;
  /** Lo que resalta: el botón de la franja, las señales del menú. */
  accent: string | null;
  font: Font | null;
  corners: Corners | null;
  edition: Edition | null;
  areas?: Areas | null;
  /** La letra de los títulos, si no es la del texto. */
  titles?: Font | null;
  size?: Exclude<(typeof SIZES)[number], 'NORMAL'> | null;
  space?: Exclude<(typeof SPACES)[number], 'NORMAL'> | null;
  /** Los bordes de los botones, si no son los de las cajas. */
  buttons?: Corners | null;
  boxes?: Exclude<(typeof BOXES)[number], 'LINE'> | null;
  door?: Exclude<(typeof DOORS)[number], 'LEFT'> | null;
  door_logo?: Exclude<(typeof DOOR_LOGOS)[number], 'NORMAL'> | null;
}
export const PLAIN_LOOK: Look = {
  frame: null,
  accent: null,
  font: null,
  corners: null,
  edition: null,
  areas: null,
};

/** Lo que ve un niño en su pantalla: sus colores de siempre, con el menú y el acento de su institución. */
export const childLook = ({ frame, accent, areas }: Look): Look => ({
  ...PLAIN_LOOK,
  frame,
  accent,
  areas: areas ?? null,
});

/** De qué tipo toma sus tamaños y sus cajas cada aspecto. */
export const like: Record<Edition, Exclude<Level, 'KINDER'>> = {
  PRIMARY: 'PRIMARY',
  SCHOOL: 'SCHOOL',
  FORMAL: 'HIGHER',
  ACADEMY: 'ACADEMY',
  CENTER: 'CENTER',
  COMPACT: 'COMPANY',
};

/** El tipo con cuyo aspecto se dibuja. El jardín tiene el suyo y no se cambia. */
export const drawnAs = (level: Level, look: Look = PLAIN_LOOK): Level =>
  look.edition === null || level === 'KINDER' ? level : like[look.edition];

export const editionOf = (level: Level): Edition =>
  EDITIONS.find((one) => like[one] === level) ?? 'SCHOOL';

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
    font: 'Inter',
    corners: 'MEDIUM',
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
    font: 'Inter',
    corners: 'SOFT',
  },
  COMPANY: {
    color: '#c2410c',
    frame: '#1f2937',
    accent: '#ffb35c',
    font: 'Archivo',
    corners: 'SQUARE',
  },
};

/** Los que venían antes. Las instituciones que ya existían los conservan. */
const before: Partial<Record<Level, { font: Font; corners: Corners }>> = {
  ACADEMY: { font: 'Poppins', corners: 'ROUND' },
  CENTER: { font: 'Work Sans', corners: 'MEDIUM' },
  HIGHER: { font: 'Source Sans 3', corners: 'MEDIUM' },
  COMPANY: { font: 'Archivo', corners: 'SOFT' },
};
/** Con qué letra y bordes viene un tipo en esta institución. */
export const shapeOf = (level: Level, classic = false): { font: Font; corners: Corners } =>
  (classic && before[level]) || usual[level];

const radii: Record<Corners, [lg: string, xl: string, xxl: string, button: string]> = {
  SQUARE: ['0.1875rem', '0.1875rem', '0.25rem', '0.1875rem'],
  SOFT: ['0.3125rem', '0.4375rem', '0.5625rem', '0.4375rem'],
  MEDIUM: ['0.625rem', '0.8125rem', '1.0625rem', '0.6875rem'],
  ROUND: ['0.875rem', '1.125rem', '1.625rem', '9999px'],
};

/** Las que no trae ningún tipo se piden recién cuando una institución las elige. */
const extra: Partial<Record<Font, () => Promise<unknown>>> = {
  Gabarito: () => import('@fontsource-variable/gabarito'),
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
export function shapeVariables({
  font,
  titles,
  corners,
  buttons,
  space,
}: Look): Record<string, string> {
  const variables: Record<string, string> = {};
  if (font) variables['--font-sans'] = variables['--font-display'] = familyOf(font);
  // Lato no tiene pesos medios: sus etiquetas se verían como el texto
  if (font === 'Lato')
    variables['--font-weight-label'] = variables['--font-weight-semibold'] = '700';
  if (titles) variables['--font-display'] = familyOf(titles);
  if (space) variables['--spacing'] = space === 'WIDE' ? '0.275rem' : '0.23rem';
  if (corners) {
    const [lg, xl, xxl, button] = radii[corners];
    Object.assign(variables, {
      '--radius-lg': lg,
      '--radius-xl': xl,
      '--radius-2xl': xxl,
      '--radius-button': button,
    });
  }
  if (buttons) variables['--radius-button'] = radii[buttons][3];
  return variables;
}

/** Cuánto crece todo lo que se lee. Se suma al tamaño que cada persona tenga en su navegador. */
export const sizeOf = ({ size }: Look) =>
  size === 'LARGER' ? '118.75%' : size === 'LARGE' ? '109.375%' : '';
