import { adjust, contrast, mix } from './contrast';
import { levels, palette } from './palette';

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
  // Contra los fondos de los tres niveles: un curso puede tener otro que su institución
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

/** Sus variables, para la página entera o para una parte de ella. */
export function brandVariables(color: string): Record<string, string> {
  const { light, dark, side } = brandColors(color);
  const both = (a: string, b: string) => `light-dark(${a}, ${b})`;
  return {
    '--color-brand': both(light.fill, dark.fill),
    '--color-on-brand': both(light.onFill, dark.onFill),
    '--color-brand-ink': both(light.text, dark.text),
    '--color-side': side,
    '--color-side-muted': mix(WHITE, side, 0.14),
  };
}

export function applyBrand(color: string, root: HTMLElement = document.documentElement): void {
  for (const [name, value] of Object.entries(brandVariables(color)))
    root.style.setProperty(name, value);
}
