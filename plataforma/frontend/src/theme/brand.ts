import { adjust, contrast, mix } from './contrast';
import { levels, NEUTRAL, palette, type SiteStyle } from './palette';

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

/** El color que eligió la institución, en las versiones que se leen bien en cada tema. */
export function brandColors(color: string): {
  light: BrandColors;
  dark: BrandColors;
  side: string;
} {
  // Contra los fondos de todos los niveles: un curso puede tener otro que su institución
  const backgrounds = (scheme: 'light' | 'dark') =>
    Object.values(levels).flatMap((level) => {
      const { page, surface, soft } = level[scheme];
      return [page, surface, soft];
    });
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

export function applyBrand(color: string, style: SiteStyle = 'COVER'): void {
  const root = document.documentElement;
  root.dataset.style = style;
  for (const [name, value] of Object.entries(brandVariables(color, style)))
    root.style.setProperty(name, value);
}

/** El sitio principal, su administración y lo que se ve antes de conocer la institución. */
export function applyNeutral(): void {
  applyBrand(NEUTRAL, 'FORMAL');
  document.documentElement.dataset.level = 'COMPANY';
}
