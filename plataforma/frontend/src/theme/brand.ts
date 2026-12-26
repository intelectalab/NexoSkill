import { adjust, contrast, mix } from './contrast';
import { NEUTRAL, palette, type Scheme, type SiteStyle, type Tints } from './palette';

export interface BrandColors {
  /** Botón principal y marcas de lo elegido. */
  fill: string;
  /** Texto sobre ese botón. */
  onFill: string;
  /** Enlaces, títulos y bordes de foco sobre el fondo. */
  text: string;
}

const WHITE = '#ffffff';
const BLACK = '#000000';
const TEXT = 4.5;
const SHAPE = 3;

function forScheme(color: string, backgrounds: string[], darkScheme: boolean): BrandColors {
  // Primero el botón se distingue del fondo; luego se elige el texto que mejor se lee encima.
  let fill = adjust(color, backgrounds, SHAPE, darkScheme ? WHITE : BLACK);
  let onFill = contrast(fill, WHITE) >= contrast(fill, BLACK) ? WHITE : palette.light.ink;
  if (contrast(fill, onFill) < TEXT) {
    // De noche se aclara, y de día se oscurece: así no se acerca al fondo
    onFill = darkScheme ? palette.light.ink : WHITE;
    fill = adjust(fill, [onFill], TEXT, darkScheme ? WHITE : BLACK);
  }
  const text = adjust(color, backgrounds, TEXT, darkScheme ? WHITE : BLACK);
  return { fill, onFill, text };
}

/**
 * El fondo, las cajas, el texto y las líneas de una institución: grises con un toque del color de su marco, para que la
 * página entera se vea suya. De noche salen de ese mismo marco, más oscuro.
 */
export function tints(color: string): Record<Scheme, Tints> {
  const frame = frameOf(color);
  const night = mix(frame, BLACK, 0.52);
  const soft = mix(frame, WHITE, 0.94);
  return {
    light: {
      page: WHITE,
      surface: WHITE,
      soft,
      ink: adjust(mix(frame, BLACK, 0.25), [soft], 13, BLACK),
      muted: adjust(mix(frame, WHITE, 0.42), [soft], 4.8, BLACK),
      line: mix(frame, WHITE, 0.83),
    },
    dark: {
      page: night,
      surface: mix(night, WHITE, 0.07),
      soft: mix(night, WHITE, 0.13),
      ink: '#f7f4f7',
      muted: mix(night, WHITE, 0.79),
      line: mix(night, WHITE, 0.28),
    },
  };
}

/** El color que eligió la institución, en las versiones que se leen bien en cada tema. */
export function brandColors(color: string): {
  light: BrandColors;
  dark: BrandColors;
  side: string;
} {
  const own = tints(color);
  // Contra sus fondos y contra los del sitio principal, donde también aparece
  const backgrounds = (scheme: Scheme) =>
    [own[scheme], palette[scheme]].flatMap(({ page, surface, soft }) => [page, surface, soft]);
  return {
    light: forScheme(color, backgrounds('light'), false),
    dark: forScheme(color, backgrounds('dark'), true),
    // Su forro, igual en los dos temas: oscuro lo justo para llevar letra blanca
    side: adjust(color, [WHITE], 6.5, BLACK),
  };
}

/**
 * ¿Hubo que cambiar el tono en el tema claro para que se lea? Se le avisa a quien lo eligió.
 * En el oscuro casi siempre se aclara, y eso no hace falta explicarlo.
 */
export function wasAdjusted(color: string): boolean {
  const { light } = brandColors(color);
  return light.fill !== color || light.text !== color;
}

/** El menú y la entrada de cada diseño: el forro del color de la institución, una hoja clara o un tono sobrio. */
function sideVariables(color: string, style: SiteStyle): Record<string, string> {
  if (style === 'CLEAN')
    return {
      '--color-side': 'var(--color-surface)',
      '--color-side-ink': 'var(--color-ink)',
      '--color-side-muted': 'var(--color-muted)',
      '--color-side-active': 'var(--color-soft)',
      '--color-side-active-ink': 'var(--color-brand-ink)',
    };
  const side = style === 'FORMAL' ? formalSide(color) : brandColors(color).side;
  return {
    '--color-side': side,
    '--color-side-ink': WHITE,
    '--color-side-muted': mix(WHITE, side, 0.14),
    '--color-side-active': 'var(--color-page)',
    '--color-side-active-ink': 'var(--color-ink)',
  };
}

/** El marco de quien ya entró. Es más oscuro que el forro del ingreso: se mira todo el día y no compite con el contenido. */
function frameVariables(color: string, style: SiteStyle): Record<string, string> {
  if (style === 'CLEAN')
    return {
      '--color-frame': 'var(--color-surface)',
      '--color-frame-ink': 'var(--color-ink)',
      '--color-frame-muted': 'var(--color-muted)',
      '--color-frame-active': 'var(--color-soft)',
    };
  const frame = style === 'FORMAL' ? formalSide(color) : frameOf(color);
  return {
    '--color-frame': frame,
    '--color-frame-ink': WHITE,
    '--color-frame-muted': mix(WHITE, frame, 0.22),
    '--color-frame-active': 'rgb(255 255 255 / 0.12)',
  };
}

export const frameOf = (color: string) => adjust(color, [WHITE], 14, BLACK);

/** Casi negro, con un toque del color de la institución. */
export const formalSide = (color: string) =>
  adjust(mix('#1b2430', color, 0.14), [WHITE], 10, BLACK);

/** Sus variables, para la página entera o para una parte de ella. */
export function brandVariables(color: string, style: SiteStyle = 'COVER'): Record<string, string> {
  const { light, dark } = brandColors(color);
  const both = (a: string, b: string) => `light-dark(${a}, ${b})`;
  return {
    '--color-brand': both(light.fill, dark.fill),
    '--color-on-brand': both(light.onFill, dark.onFill),
    '--color-brand-ink': both(light.text, dark.text),
    ...sideVariables(color, style),
    ...frameVariables(color, style),
  };
}

/** Lo mismo, más sus propios fondos, texto y líneas: el aspecto completo de una institución. */
export function lookVariables(color: string, style: SiteStyle = 'COVER'): Record<string, string> {
  const { light, dark } = tints(color);
  const own = (Object.keys(light) as (keyof Tints)[]).map((name) => [
    `--color-${name}`,
    `light-dark(${light[name]}, ${dark[name]})`,
  ]);
  return {
    '--color-hero': frameOf(color),
    ...Object.fromEntries(own),
    ...brandVariables(color, style),
  } as Record<string, string>;
}

let applied: string[] = [];
function apply(variables: Record<string, string>, style: SiteStyle): void {
  const root = document.documentElement;
  root.dataset.style = style;
  for (const name of applied) root.style.removeProperty(name);
  applied = Object.keys(variables);
  for (const [name, value] of Object.entries(variables)) root.style.setProperty(name, value);
}

export function applyBrand(color: string, style: SiteStyle = 'COVER'): void {
  delete document.documentElement.dataset.site;
  apply(lookVariables(color, style), style);
}

/** El sitio principal, su administración y lo que se ve antes de conocer la institución. */
export function applyNeutral(): void {
  apply(brandVariables(NEUTRAL, 'FORMAL'), 'FORMAL');
  document.documentElement.dataset.level = 'COMPANY';
  document.documentElement.dataset.site = 'MAIN';
}
